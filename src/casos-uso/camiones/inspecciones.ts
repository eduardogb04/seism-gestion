/**
 * Las inspecciones de un camión del cliente y sus cuatro relojes (R11,
 * SYSTEM_SPEC §7.2). Las inspecciones nacen al finalizar un servicio
 * (`registrarInspeccionesAlFinalizar`, en `generacion-de-vencimientos.ts`); acá se leen, se corrigen en la ficha
 * del camión y se cotiza su renovación.
 *
 * - Toda escritura recibe el `Actor` primero, exige un rol que escriba
 *   (`AUT-0009`) y corre entera en una transacción.
 * - Lo que la persona corrige vuelve por campo, no se lanza.
 */

import { z } from "zod";
import {
  type EstadoDeReloj,
  esTipoDeInspeccion,
  type Reloj as RelojDeInspeccion,
  relojesDe,
  TIPOS_DE_INSPECCION,
  type TipoDeInspeccion,
} from "../../dominio/camiones/relojes.ts";
import type { Actor } from "../../dominio/compartido/actor.ts";
import {
  crearAuditable,
  marcarActualizado,
} from "../../dominio/compartido/auditable.ts";
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import { identificadorDesde } from "../../dominio/compartido/identificador.ts";
import { formatearISO, type Reloj } from "../../dominio/compartido/reloj.ts";
import type { GeneradorId } from "../../puertos/generador-id.ts";
import type { LectorConfiguracion } from "../../puertos/repositorios/configuracion.ts";
import type { Transaccional } from "../../puertos/repositorios/transaccion.ts";
import { type ErroresPorCampo, TODAS, validarEscrito } from "../abm/abm.ts";
import type { CamposAbm, Escrito } from "../abm/definicion.ts";
import { opcional } from "../abm/validaciones.ts";
import { vigentePorId } from "../servicios/planificacion.ts";
import {
  altaDeServicio,
  ROLES_QUE_ESCRIBEN_SERVICIOS,
  servicioVigenteBloqueado,
} from "../servicios/servicios.ts";
import { exigirRol } from "../usuarios/reglas.ts";
import { diasDeAvisoDeReloj } from "./dias-de-aviso.ts";

type Dependencias = {
  readonly transaccional: Transaccional;
  readonly reloj: Reloj;
  readonly generadorId: GeneradorId;
  readonly configuracion: LectorConfiguracion;
};

type Resultado =
  | { readonly ok: true }
  | { readonly ok: false; readonly errores: ErroresPorCampo };

export type FichaDeCamion = {
  readonly id: string;
  readonly patenteTractor: string;
  readonly patenteCisterna: string | null;
  readonly tipo: string;
  readonly capacidadLitros: number;
  readonly cliente: { readonly id: string; readonly nombre: string };
  readonly relojes: readonly (RelojDeInspeccion & {
    /** Hay algo para renovar: está por vencer o vencido. */
    readonly urgente: boolean;
  })[];
  readonly inspecciones: readonly {
    readonly id: string;
    readonly tipo: TipoDeInspeccion;
    /** `aaaa-mm-dd`. */
    readonly fecha: string;
    readonly resultado: string;
    readonly observaciones: string;
    readonly servicio: { readonly id: string; readonly codigo: string } | null;
    /** Lo guardado, tal cual, para editarlo en el lugar. */
    readonly escrito: Readonly<Record<string, string>>;
  }[];
  readonly puedeCotizar: boolean;
};

export type CasosUsoInspecciones = {
  ficha(camionId: string): Promise<FichaDeCamion>;
  /** Corrige la fecha, el resultado y las observaciones de una inspección. */
  guardar(actor: Actor, id: string, escrito: Escrito): Promise<Resultado>;
  /**
   * Crea un servicio en «Creado» para el cliente del camión, con el camión y
   * las inspecciones por vencer o vencidas (las cuatro si no hay ninguna), y
   * devuelve su id.
   */
  cotizarRenovacion(
    actor: Actor,
    camionId: string,
  ): Promise<{ readonly servicioId: string }>;
};

export const CAMPOS_DE_INSPECCION: CamposAbm = [
  ["fecha", { tipo: "fecha", etiqueta: "Fecha" }],
  [
    "resultado",
    {
      tipo: "opcion",
      etiqueta: "Resultado",
      opciones: [
        { valor: "aprobado", etiqueta: "Aprobado" },
        { valor: "observado", etiqueta: "Observado" },
      ],
    },
  ],
  [
    "observaciones",
    { tipo: "texto", etiqueta: "Observaciones", opcional: true },
  ],
];

const VALIDACION_DE_INSPECCION = z.object({
  fecha: z.string(),
  resultado: z.enum(["aprobado", "observado"], "Elegí el resultado."),
  observaciones: opcional(500),
});

const ESTADOS_URGENTES: readonly EstadoDeReloj[] = ["por_vencer", "vencido"];

export function crearCasosUsoInspecciones({
  transaccional,
  reloj,
  generadorId,
  configuracion,
}: Dependencias): CasosUsoInspecciones {
  return {
    async ficha(camionId) {
      const diasDeAviso = await diasDeAvisoDeReloj(configuracion);
      return transaccional.ejecutar(async (repos) => {
        const camion = (await repos.abm("Camion").buscarPorIds([camionId]))[0];
        if (camion === undefined || camion.eliminadoEn !== undefined) {
          throw nuevoError(catalogo.DOM_0009, {
            entidad: "Camion",
            id: camionId,
          });
        }
        const cliente = (
          await repos.abm("Cliente").buscarPorIds([camion.valor.clienteId])
        )[0];
        const inspecciones = await repos.inspecciones.listarDe(camionId);
        const servicios = new Map<string, string>();
        for (const { valor } of inspecciones) {
          if (valor.servicioId !== null && !servicios.has(valor.servicioId)) {
            const servicio = await repos.servicios.buscarPorId(
              valor.servicioId,
            );
            if (servicio !== null) {
              servicios.set(valor.servicioId, servicio.valor.codigo);
            }
          }
        }
        const hoy = formatearISO(reloj.ahora()).slice(0, 10);
        const relojes = relojesDe(
          inspecciones.map(({ valor }) => valor),
          hoy,
          diasDeAviso,
        ).map((r) => ({ ...r, urgente: ESTADOS_URGENTES.includes(r.estado) }));
        return {
          id: camion.valor.id,
          patenteTractor: camion.valor.patenteTractor,
          patenteCisterna: camion.valor.patenteCisterna,
          tipo: camion.valor.tipo,
          capacidadLitros: camion.valor.capacidadLitros,
          cliente: {
            id: camion.valor.clienteId,
            nombre: cliente?.valor.razonSocial ?? "",
          },
          relojes,
          inspecciones: inspecciones.flatMap(({ valor }) =>
            esTipoDeInspeccion(valor.tipo)
              ? [
                  {
                    id: valor.id,
                    tipo: valor.tipo,
                    fecha: valor.fecha,
                    resultado: valor.resultado,
                    observaciones: valor.observaciones ?? "",
                    servicio:
                      valor.servicioId === null
                        ? null
                        : {
                            id: valor.servicioId,
                            codigo: servicios.get(valor.servicioId) ?? "",
                          },
                    escrito: {
                      fecha: valor.fecha,
                      resultado: valor.resultado,
                      observaciones: valor.observaciones ?? "",
                    },
                  },
                ]
              : [],
          ),
          puedeCotizar: relojes.some(({ urgente }) => urgente),
        };
      });
    },

    guardar(actor, id, escrito) {
      return transaccional.ejecutar(async (repos) => {
        await exigirRol(
          repos.usuarios,
          actor,
          ROLES_QUE_ESCRIBEN_SERVICIOS,
          catalogo.AUT_0009,
        );
        const actual = await vigentePorId(
          repos.inspecciones.buscarPorId,
          "Inspeccion",
          id,
        );
        const validado = validarEscrito(
          CAMPOS_DE_INSPECCION,
          VALIDACION_DE_INSPECCION,
          escrito,
        );
        if (!validado.ok) {
          return validado;
        }
        const cambiado = marcarActualizado(
          actual,
          { ...actual.valor, ...validado.datos },
          actor,
          reloj,
        );
        if (!cambiado.ok) {
          throw nuevoError(catalogo.DOM_0009, { entidad: "Inspeccion", id });
        }
        await repos.inspecciones.actualizar(
          actor,
          cambiado.valor,
          "actualizar",
        );
        return { ok: true };
      });
    },

    cotizarRenovacion(actor, camionId) {
      return transaccional.ejecutar(async (repos) => {
        await exigirRol(
          repos.usuarios,
          actor,
          ROLES_QUE_ESCRIBEN_SERVICIOS,
          catalogo.AUT_0009,
        );
        const camion = (await repos.abm("Camion").buscarPorIds([camionId]))[0];
        if (camion === undefined || camion.eliminadoEn !== undefined) {
          throw nuevoError(catalogo.DOM_0009, {
            entidad: "Camion",
            id: camionId,
          });
        }
        const hoy = formatearISO(reloj.ahora()).slice(0, 10);
        const relojes = relojesDe(
          (await repos.inspecciones.listarDe(camionId)).map(
            ({ valor }) => valor,
          ),
          hoy,
          await diasDeAvisoDeReloj(configuracion),
        );
        const urgentes = relojes
          .filter(({ estado }) => ESTADOS_URGENTES.includes(estado))
          .map(({ tipo }) => tipo);
        // El tipo del último servicio del camión; sin servicios, el primer tipo activo.
        const ultimoId =
          await repos.serviciosCamiones.ultimoServicioDe(camionId);
        const ultimo =
          ultimoId === null
            ? null
            : await repos.servicios.buscarPorId(ultimoId);
        const tipoServicioId =
          ultimo?.valor.tipoServicioId ??
          (
            await repos.abm("TipoServicio").listar({
              buscaEn: [],
              filtros: [],
              marcadas: ["activo"],
              periodo: null,
              orden: "nombre",
              direccion: "asc",
              saltear: 0,
              cantidad: TODAS,
            })
          ).registros[0]?.valor.id;
        if (tipoServicioId === undefined) {
          throw nuevoError(catalogo.DOM_0037, { camionId });
        }
        const alta = await altaDeServicio(actor, repos, reloj, generadorId, {
          clienteId: camion.valor.clienteId,
          tipoServicioId,
          titulo: `Renovación de inspecciones ${camion.valor.patenteTractor}`,
          modalidad: "puntual",
          // `exigirRol` solo deja pasar a una persona.
          responsableId: actor.tipo === "persona" ? actor.usuarioId : "",
          fechaPedido: hoy,
          vigenciaDesde: "",
          vigenciaHasta: "",
          observaciones: "",
        });
        if (!alta.ok) {
          throw nuevoError(catalogo.DOM_0037, { camionId });
        }
        await servicioVigenteBloqueado(repos, alta.id);
        await repos.serviciosCamiones.crear(
          actor,
          crearAuditable(
            {
              id: identificadorDesde<string>(generadorId.generar()),
              servicioId: alta.id,
              camionId,
              inspecciones:
                urgentes.length === 0 ? [...TIPOS_DE_INSPECCION] : urgentes,
            },
            actor,
            reloj,
          ),
        );
        return { servicioId: alta.id };
      });
    },
  };
}
