/**
 * Las cotizaciones de un servicio (F2-05, ADR 0035): la cabecera más el
 * documento, que es el detalle. Una cotización no se edita; se anula.
 *
 * - Toda escritura recibe el `Actor` primero, exige un rol que escriba
 *   (`AUT-0009`) y corre entera en una transacción: el metadato del archivo
 *   (los bytes ya están en el almacén), la cabecera y, si el servicio estaba
 *   «Creado», su paso a «Cotizado». En «Cotizado», una cotización más es una
 *   versión nueva y el estado no cambia. Cargar y anular, solo en «Creado» y
 *   «Cotizado» (`DOM-0018`, F3-01).
 * - La versión es la mayor del servicio más uno, calculada **dentro** de la
 *   transacción con la fila del servicio tomada: dos altas a la vez se turnan.
 * - El motivo de la revisión se pide desde la segunda. Un formulario que se abrió
 *   cuando esta era la primera no trae el campo: vuelve con un aviso para reabrirlo.
 * - Lo que la persona corrige (un campo o el archivo) vuelve por campo, no se lanza.
 */

import { z } from "zod";
import type { Actor } from "../../dominio/compartido/actor.ts";
import {
  crearAuditable,
  marcarEliminado,
} from "../../dominio/compartido/auditable.ts";
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import { identificadorDesde } from "../../dominio/compartido/identificador.ts";
import {
  formatearImporte,
  type Importe,
  MONEDAS,
  type Moneda,
} from "../../dominio/compartido/importe.ts";
import { formatearISO } from "../../dominio/compartido/reloj.ts";
import { leerCobro } from "../../dominio/servicios/hitos-cobrables.ts";
import type { DatosCotizacion } from "../../puertos/repositorios/cotizaciones.ts";
import type { Transaccional } from "../../puertos/repositorios/transaccion.ts";
import {
  type ErroresPorCampo,
  nombresDeActores,
  validarEscrito,
} from "../abm/abm.ts";
import {
  type CamposAbm,
  diaConBarras,
  type Escrito,
} from "../abm/definicion.ts";
import { opcional } from "../abm/validaciones.ts";
import {
  type ArchivoSubido,
  type DependenciasDeAdjuntos,
  marcarDocumentoEliminado,
  registrarDocumento,
  tamanoLegible,
  validarArchivo,
} from "../documentos/documentos.ts";
import { exigirRol } from "../usuarios/reglas.ts";
import { cambiarPorCausa, exigirEtapa } from "./ciclo.ts";
import { agregarHitosAlServicio, type HitoNuevo } from "./planificacion.ts";
import {
  ROLES_QUE_ESCRIBEN_SERVICIOS,
  servicioVigente,
  servicioVigenteBloqueado,
} from "./servicios.ts";

const esquemaId = z.uuid();

/** Si el pliego no fija la vigencia, 30 días corridos desde la emisión. */
const VIGENCIA_POR_DEFECTO = 30;

const MENSAJE_FORMULARIO_VIEJO =
  "Mientras tanto se cargó otra cotización de este servicio y esta pide el motivo de la revisión: cerrá la ventana y volvé a abrirla.";

type Dependencias = DependenciasDeAdjuntos & {
  readonly transaccional: Transaccional;
};

/** Un hito que se crea junto con la cotización (H1), como lo escribe quien lo propone: el cobro es importe **o** porcentaje. */
export type HitoDeCotizacion = {
  readonly texto: string;
  readonly importe?: string | undefined;
  readonly moneda?: string | undefined;
  readonly porcentaje?: string | undefined;
};

const MAXIMO_DE_HITOS = 30;

/** Los hitos escritos a los que se crean; los errores van al campo `hitos`. */
function leerHitosDeCotizacion(
  hitos: readonly HitoDeCotizacion[],
):
  | { readonly ok: true; readonly nuevos: readonly HitoNuevo[] }
  | { readonly ok: false; readonly mensaje: string } {
  if (hitos.length > MAXIMO_DE_HITOS) {
    return {
      ok: false,
      mensaje: `Se cargan hasta ${MAXIMO_DE_HITOS} hitos por vez.`,
    };
  }
  const nuevos: HitoNuevo[] = [];
  for (const [lugar, hito] of hitos.entries()) {
    const texto = hito.texto.replace(/\s+/g, " ").trim();
    if (texto === "" || texto.length > 200) {
      return {
        ok: false,
        mensaje: `El hito ${lugar + 1} tiene que tener un texto de hasta 200 caracteres.`,
      };
    }
    const importe = (hito.importe ?? "").trim();
    const porcentaje = (hito.porcentaje ?? "").trim();
    if (importe !== "" && porcentaje !== "") {
      return {
        ok: false,
        mensaje: `El hito «${texto}» lleva importe o porcentaje, no los dos.`,
      };
    }
    const cobro = leerCobro({
      cobro: importe !== "" ? "importe" : porcentaje !== "" ? "porcentaje" : "",
      importe,
      moneda: hito.moneda ?? null,
      porcentaje,
    });
    if (!cobro.ok) {
      return {
        ok: false,
        mensaje: `Hito «${texto}»: ${Object.values(cobro.errores)[0] ?? "revisá lo que se cobra."}`,
      };
    }
    nuevos.push({ texto, cobro: cobro.cobro });
  }
  return { ok: true, nuevos };
}

type ResultadoDeCotizacion =
  | { readonly ok: true; readonly id: string; readonly version: number }
  | { readonly ok: false; readonly errores: ErroresPorCampo };

/** Una cotización como se ve en la tabla del servicio. */
export type CotizacionListada = {
  readonly id: string;
  readonly version: number;
  /** dd/mm/aaaa. */
  readonly fecha: string;
  /** `ARS 12.500,00`. */
  readonly importe: string;
  /** El mismo importe sin formatear: para comparar versiones (F6-01). */
  readonly monto: Importe<Moneda>;
  /** Vacío en la primera. */
  readonly motivo: string;
  /** Vacío si no tiene. */
  readonly observaciones: string;
  readonly documento: {
    readonly id: string;
    readonly nombre: string;
    readonly tamano: string;
  };
  /** El email de quien la cargó. */
  readonly quien: string;
};

type FormularioDeCotizacion = {
  readonly campos: CamposAbm;
  /** Lo que trae el formulario al abrirse: la fecha de hoy. */
  readonly escrito: Escrito;
};

export type CasosUsoCotizaciones = {
  /** Las no anuladas, la más nueva primero. */
  listar(servicioId: string): Promise<readonly CotizacionListada[]>;
  /** El formulario de la próxima: trae el motivo si ya hubo una. */
  formulario(servicioId: string): Promise<FormularioDeCotizacion>;
  /**
   * `archivo` es `null` si no se eligió ninguno. `hitos` (H1) se suman al final de los
   * que ya tiene el servicio, que nunca se tocan.
   */
  crear(
    actor: Actor,
    servicioId: string,
    escrito: Escrito,
    archivo: ArchivoSubido | null,
    hitos?: readonly HitoDeCotizacion[],
  ): Promise<ResultadoDeCotizacion>;
  /** La anula (baja lógica, con su documento); su versión no se reutiliza. */
  marcarEliminado(actor: Actor, id: string): Promise<void>;
};

function camposDeCotizacion(conMotivo: boolean): CamposAbm {
  return [
    ["fecha", { tipo: "fecha", etiqueta: "Fecha" }],
    ["importe", { tipo: "importe", etiqueta: "Importe" }],
    [
      "vigenciaDias",
      {
        tipo: "numero",
        etiqueta: "Vigencia (días)",
        decimales: 0,
        opcional: true,
      },
    ],
    ...(conMotivo
      ? ([
          ["motivo", { tipo: "textoLargo", etiqueta: "Motivo de la revisión" }],
        ] as const)
      : []),
    ["observaciones", { tipo: "textoLargo", etiqueta: "Observaciones" }],
  ];
}

/** Lo que se escribe en el formulario: la cabecera sin lo que pone el sistema. */
type DatosEscritos = Omit<
  DatosCotizacion,
  "servicioId" | "version" | "documentoId"
>;

function validacionDeCotizacion(conMotivo: boolean): z.ZodType<DatosEscritos> {
  const sinMotivo = z.object({
    fecha: z.string(),
    importe: z.object({
      centavos: z.bigint().positive("El importe tiene que ser mayor que cero."),
      moneda: z.enum(MONEDAS),
    }),
    vigenciaDias: z
      .number()
      .int()
      .min(1, "La vigencia tiene que ser de al menos un día.")
      .max(3650, "La vigencia no puede pasar de 3650 días.")
      .nullable(),
    observaciones: opcional(2000),
  });
  return conMotivo
    ? sinMotivo.extend({
        motivo: z
          .string("Escribí el motivo de la revisión.")
          .trim()
          .max(500, "No puede pasar de 500 caracteres."),
      })
    : sinMotivo.transform((datos) => ({ ...datos, motivo: null }));
}

export function crearCasosUsoCotizaciones({
  transaccional,
  ...adjuntos
}: Dependencias): CasosUsoCotizaciones {
  const { reloj, generadorId } = adjuntos;
  return {
    listar(servicioId) {
      return transaccional.ejecutar(async (repos) => {
        await servicioVigente(repos, servicioId);
        const cotizaciones = await repos.cotizaciones.listarDe(servicioId);
        const documentos = await repos.documentos.buscarPorIds(
          cotizaciones.map(({ valor }) => valor.documentoId),
        );
        const quien = await nombresDeActores(repos);
        return cotizaciones.map(({ valor, creadoPor }) => {
          const documento = documentos.find(
            (candidato) => candidato.valor.id === valor.documentoId,
          )?.valor;
          if (documento === undefined) {
            throw nuevoError(catalogo.INF_0001, {
              motivo: "hay una cotización sin su documento",
              id: valor.id,
            });
          }
          return {
            id: valor.id,
            version: valor.version,
            fecha: diaConBarras(valor.fecha),
            importe: formatearImporte(valor.importe),
            monto: valor.importe,
            motivo: valor.motivo ?? "",
            observaciones: valor.observaciones ?? "",
            documento: {
              id: documento.id,
              nombre: documento.nombre,
              tamano: tamanoLegible(documento.tamano),
            },
            quien: quien(creadoPor),
          };
        });
      });
    },

    formulario(servicioId) {
      return transaccional.ejecutar(async (repos) => {
        await servicioVigente(repos, servicioId);
        const hayAnterior =
          (await repos.cotizaciones.ultimaVersion(servicioId)) > 0;
        return {
          campos: camposDeCotizacion(hayAnterior),
          escrito: {
            fecha: formatearISO(reloj.ahora()).slice(0, 10),
            vigenciaDias: String(VIGENCIA_POR_DEFECTO),
          },
        };
      });
    },

    crear(actor, servicioId, escrito, archivo, hitos = []) {
      return transaccional.ejecutar(async (repos) => {
        await exigirRol(
          repos.usuarios,
          actor,
          ROLES_QUE_ESCRIBEN_SERVICIOS,
          catalogo.AUT_0009,
        );
        await servicioVigenteBloqueado(repos, servicioId);
        await exigirEtapa(repos, servicioId, "cotizacion");
        const version = await repos.cotizaciones.siguienteVersion(servicioId);
        const conMotivo = version > 1;
        if (conMotivo && escrito.motivo === undefined) {
          // El formulario se abrió cuando esta era la primera y no trae el campo: se avisa donde sí hay un campo.
          return { ok: false, errores: { archivo: MENSAJE_FORMULARIO_VIEJO } };
        }
        const validado = validarEscrito(
          camposDeCotizacion(conMotivo),
          validacionDeCotizacion(conMotivo),
          escrito,
        );
        const adjunto = validarArchivo(archivo);
        const nuevos = leerHitosDeCotizacion(hitos);
        if (!validado.ok || !adjunto.ok || !nuevos.ok) {
          return {
            ok: false,
            errores: {
              ...(validado.ok ? {} : validado.errores),
              ...(adjunto.ok ? {} : { archivo: adjunto.mensaje }),
              ...(nuevos.ok ? {} : { hitos: nuevos.mensaje }),
            },
          };
        }
        const documentoId = await registrarDocumento(
          actor,
          repos,
          adjuntos,
          adjunto.archivo,
        );
        const id = identificadorDesde<string>(generadorId.generar());
        await repos.cotizaciones.crear(
          actor,
          crearAuditable(
            { ...validado.datos, servicioId, version, documentoId, id },
            actor,
            reloj,
          ),
        );
        await agregarHitosAlServicio(
          actor,
          repos,
          reloj,
          generadorId,
          servicioId,
          nuevos.nuevos,
        );
        await cambiarPorCausa(
          actor,
          repos,
          reloj,
          servicioId,
          "cotizacion",
          `Cotización v${version} cargada`,
        );
        return { ok: true, id, version };
      });
    },

    marcarEliminado(actor, id) {
      return transaccional.ejecutar(async (repos) => {
        await exigirRol(
          repos.usuarios,
          actor,
          ROLES_QUE_ESCRIBEN_SERVICIOS,
          catalogo.AUT_0009,
        );
        const actual = esquemaId.safeParse(id).success
          ? await repos.cotizaciones.buscarPorId(id)
          : null;
        const eliminada =
          actual === null ? null : marcarEliminado(actual, actor, reloj);
        if (actual === null || eliminada === null || !eliminada.ok) {
          throw nuevoError(catalogo.DOM_0009, { entidad: "Cotización", id });
        }
        await servicioVigenteBloqueado(repos, actual.valor.servicioId);
        await exigirEtapa(repos, actual.valor.servicioId, "cotizacion");
        await repos.cotizaciones.actualizar(actor, eliminada.valor, "eliminar");
        await marcarDocumentoEliminado(
          actor,
          repos,
          reloj,
          actual.valor.documentoId,
        );
      });
    },
  };
}
