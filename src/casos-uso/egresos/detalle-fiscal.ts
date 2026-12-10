/**
 * El detalle fiscal de un egreso (B1): tipo de comprobante del proveedor, punto
 * de venta, número, período fiscal y el desglose del importe. Se carga en el
 * lugar desde la pantalla del egreso, o solo con un atajo (factura A al 21 %
 * o al 10,5 %, o «sin crédito fiscal») que completa el desglose desde el total.
 *
 * - Un egreso sin desglose es válido: se muestra «sin detalle fiscal» (lo que
 *   ya estaba cargado queda así). Con desglose, su suma es el total del egreso
 *   y el IVA de cada alícuota no se aparta del neto por la alícuota más de $1
 *   (`desglose.ts` del dominio); si no, **no se guarda** y vuelve el motivo.
 * - Cambiar el desglose da de baja las líneas que había y crea las nuevas, en
 *   una transacción, con su auditoría.
 * - Puede traer el archivo del comprobante (el que leyó el lector de la
 *   pantalla o el que manda el conector): si el egreso no tiene comprobante, lo
 *   adjunta con el nombre automático; si ya tiene, no lo reemplaza y avisa.
 * - Lo que se muestra sale ya escrito: `app` no importa el dominio salvo por tipos.
 */

import { z } from "zod";
import type { Actor } from "../../dominio/compartido/actor.ts";
import { marcarActualizado } from "../../dominio/compartido/auditable.ts";
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import {
  esNumeroFiscal,
  esPeriodoFiscal,
  nombreDeJurisdiccion,
  periodoFiscalDe,
} from "../../dominio/compartido/fiscal.ts";
import {
  crearImporte,
  formatearImporte,
  formatearMonto,
} from "../../dominio/compartido/importe.ts";
import type { Reloj } from "../../dominio/compartido/reloj.ts";
import {
  creditoFiscalIva,
  erroresDeDesglose,
  esConceptoDeDesglose,
  esFacturaA,
  esTipoDeComprobanteEgreso,
  type FilaDeDesglose,
  nombreDeConcepto,
  nombreDeTipoDeComprobanteEgreso,
} from "../../dominio/egresos/desglose.ts";
import { esFacturaDelExterior } from "../../dominio/egresos/exterior.ts";
import type { GeneradorId } from "../../puertos/generador-id.ts";
import type { RegistroAbm } from "../../puertos/repositorios/abm.ts";
import type {
  RepositoriosEnTransaccion,
  Transaccional,
} from "../../puertos/repositorios/transaccion.ts";
import type { ErroresPorCampo } from "../abm/abm.ts";
import type { Escrito } from "../abm/definicion.ts";
import { EGRESOS } from "../abm/egresos.ts";
import {
  type ArchivoSubido,
  type DependenciasDeAdjuntos,
  registrarDocumento,
  validarArchivo,
} from "../documentos/documentos.ts";
import { exigirRol } from "../usuarios/reglas.ts";
import {
  type AtajoFiscal,
  filasDelAtajo,
  lineasEscritas,
  reemplazarDesglose,
} from "./desglose-de-egreso.ts";

export { PREFIJO_DE_LINEA } from "./desglose-de-egreso.ts";

/** Una línea del desglose como se muestra y se edita. */
export type LineaVisible = {
  readonly concepto: string;
  readonly conceptoTexto: string;
  readonly jurisdiccion: string;
  readonly jurisdiccionTexto: string;
  /** `1.234,50`, sin moneda: lo que vuelve a leer el formulario. */
  readonly importe: string;
};

export type DetalleFiscal = {
  readonly egresoId: string;
  readonly concepto: string;
  /** `ARS 12.100,00`. */
  readonly total: string;
  readonly moneda: string;
  readonly tipoComprobante: string;
  readonly tipoComprobanteTexto: string;
  readonly puntoVenta: string;
  readonly numero: string;
  readonly periodoFiscal: string;
  readonly lineas: readonly LineaVisible[];
  /** `ARS 2.100,00`: la suma de los IVA del desglose. */
  readonly creditoFiscal: string;
  /** Por qué el desglose no cierra (el egreso cambió de total después, por ejemplo). */
  readonly avisos: readonly string[];
  readonly sinDetalle: boolean;
  /** Si el egreso ya tiene el archivo del comprobante. */
  readonly conComprobante: boolean;
};

export const AVISO_YA_TENIA_COMPROBANTE =
  "El egreso ya tenía comprobante; no se reemplazó.";

type Resultado =
  | { readonly ok: true; readonly avisos: readonly string[] }
  | { readonly ok: false; readonly errores: ErroresPorCampo };

export type CasosUsoDetalleFiscal = {
  /** `DOM-0009` si el egreso no existe o está dado de baja. */
  ver(egresoId: string): Promise<DetalleFiscal>;
  /**
   * Guarda el comprobante y el desglose escritos; lo que se corrige vuelve por
   * campo. Con `archivo`, lo adjunta si el egreso no tenía (si tenía, avisa).
   */
  guardar(
    actor: Actor,
    egresoId: string,
    escrito: Escrito,
    archivo?: ArchivoSubido | null,
  ): Promise<Resultado>;
  /** Completa el desglose desde el total del egreso con un atajo (reemplaza el que había). */
  aplicarAtajo(
    actor: Actor,
    egresoId: string,
    atajo: AtajoFiscal,
  ): Promise<void>;
  /** Cuáles de esos egresos son factura A y no tienen desglose: el listado los marca. */
  sinDetalle(egresoIds: readonly string[]): Promise<ReadonlySet<string>>;
};

type Dependencias = {
  readonly transaccional: Transaccional;
  readonly reloj: Reloj;
  readonly generadorId: GeneradorId;
  readonly adjuntos: Pick<DependenciasDeAdjuntos, "almacen" | "nuevaClave">;
};

const esquemaId = z.uuid();

function filaDeLinea({
  valor,
}: {
  readonly valor: {
    concepto: string;
    jurisdiccion: string | null;
    importeCentavos: bigint;
  };
}): FilaDeDesglose | null {
  return esConceptoDeDesglose(valor.concepto)
    ? {
        concepto: valor.concepto,
        jurisdiccion: valor.jurisdiccion,
        centavos: valor.importeCentavos,
      }
    : null;
}

async function egresoVigente(
  repos: RepositoriosEnTransaccion,
  id: string,
): Promise<RegistroAbm<"Egreso">> {
  const egreso = esquemaId.safeParse(id).success
    ? await repos.abm("Egreso").buscarPorId(id)
    : null;
  if (egreso === null || egreso.eliminadoEn !== undefined) {
    throw nuevoError(catalogo.DOM_0009, { entidad: "Egreso", id });
  }
  return egreso;
}

export function crearCasosUsoDetalleFiscal({
  transaccional,
  reloj,
  generadorId,
  adjuntos,
}: Dependencias): CasosUsoDetalleFiscal {
  return {
    ver(egresoId) {
      return transaccional.ejecutar(async (repos) => {
        const { valor } = await egresoVigente(repos, egresoId);
        const filas = (await repos.desgloseDeEgresos.listarDe([egresoId]))
          .map(filaDeLinea)
          .flatMap((fila) => (fila === null ? [] : [fila]));
        const moneda = valor.importe.moneda;
        return {
          egresoId,
          concepto: valor.concepto,
          total: formatearImporte(valor.importe),
          moneda,
          tipoComprobante: valor.tipoComprobante ?? "",
          tipoComprobanteTexto:
            valor.tipoComprobante === null
              ? ""
              : nombreDeTipoDeComprobanteEgreso(valor.tipoComprobante),
          puntoVenta: valor.puntoVenta === null ? "" : String(valor.puntoVenta),
          numero:
            valor.numeroComprobanteFiscal === null
              ? ""
              : String(valor.numeroComprobanteFiscal),
          periodoFiscal: valor.periodoFiscal ?? periodoFiscalDe(valor.fecha),
          lineas: filas.map((fila) => ({
            concepto: fila.concepto,
            conceptoTexto: nombreDeConcepto(fila.concepto),
            jurisdiccion: fila.jurisdiccion ?? "",
            jurisdiccionTexto:
              fila.jurisdiccion === null
                ? ""
                : nombreDeJurisdiccion(fila.jurisdiccion),
            importe: formatearMonto(crearImporte(fila.centavos, moneda)),
          })),
          creditoFiscal: formatearImporte(
            crearImporte(creditoFiscalIva(filas), moneda),
          ),
          avisos: erroresDeDesglose(valor.importe, filas),
          sinDetalle: filas.length === 0,
          conComprobante: valor.comprobanteId !== null,
        };
      });
    },

    guardar(actor, egresoId, escrito, archivo = null) {
      return transaccional.ejecutar(async (repos) => {
        await exigirRol(
          repos.usuarios,
          actor,
          EGRESOS.rolesQueEscriben,
          catalogo.AUT_0009,
        );
        const actual = await egresoVigente(repos, egresoId);
        const moneda = actual.valor.importe.moneda;
        const errores: Record<string, string> = {};

        const tipo = (escrito.tipoComprobante ?? "").trim();
        if (tipo !== "" && !esTipoDeComprobanteEgreso(tipo)) {
          errores.tipoComprobante = "Elegí un tipo de la lista.";
        }
        const numeroDe = (campo: string, digitos: number) => {
          const texto = (escrito[campo] ?? "").trim();
          if (texto === "") {
            return null;
          }
          const numero = Number(texto);
          if (!/^\d+$/.test(texto) || !esNumeroFiscal(numero, digitos)) {
            errores[campo] =
              `Escribí un número entero de hasta ${digitos} dígitos.`;
            return null;
          }
          return numero;
        };
        const puntoVenta = numeroDe("puntoVenta", 5);
        const numero = numeroDe("numeroComprobanteFiscal", 8);
        const periodoEscrito = (escrito.periodoFiscal ?? "").trim();
        if (periodoEscrito !== "" && !esPeriodoFiscal(periodoEscrito)) {
          errores.periodoFiscal = "Escribí el mes como aaaa-mm (2026-12).";
        }

        const leidas = lineasEscritas(escrito, moneda);
        const filas = leidas.filas;
        Object.assign(errores, leidas.errores);
        if (Object.keys(errores).length === 0) {
          const motivos = erroresDeDesglose(actual.valor.importe, filas);
          if (motivos.length > 0) {
            errores.desglose = motivos.join(" ");
          }
        }
        const adjunto = archivo === null ? null : validarArchivo(archivo);
        if (adjunto !== null && !adjunto.ok) {
          errores.archivo = adjunto.mensaje;
        }
        if (Object.keys(errores).length > 0) {
          return { ok: false, errores };
        }

        const datos = {
          ...actual.valor,
          tipoComprobante: tipo === "" ? null : tipo,
          puntoVenta,
          numeroComprobanteFiscal: numero,
          periodoFiscal:
            periodoEscrito === ""
              ? periodoFiscalDe(actual.valor.fecha)
              : periodoEscrito,
        };
        const avisos: string[] = [];
        // El archivo leído se adjunta solo si el egreso no tenía: nunca reemplaza uno.
        let comprobanteId = actual.valor.comprobanteId;
        if (adjunto?.ok === true) {
          if (comprobanteId === null) {
            const nombre =
              (await EGRESOS.nombreDelArchivo?.(
                repos,
                datos,
                adjunto.archivo.nombre,
              )) ?? adjunto.archivo.nombre;
            comprobanteId = await registrarDocumento(
              actor,
              repos,
              { ...adjuntos, reloj, generadorId },
              { ...adjunto.archivo, nombre },
            );
          } else {
            avisos.push(AVISO_YA_TENIA_COMPROBANTE);
          }
        }
        const cambiado = marcarActualizado(
          actual,
          { ...datos, comprobanteId },
          actor,
          reloj,
        );
        if (!cambiado.ok) {
          throw nuevoError(catalogo.DOM_0009, {
            entidad: "Egreso",
            id: egresoId,
          });
        }
        await repos
          .abm("Egreso")
          .actualizar(actor, cambiado.valor, "actualizar");
        await reemplazarDesglose(
          repos,
          actor,
          reloj,
          generadorId,
          egresoId,
          filas,
        );
        return { ok: true, avisos };
      });
    },

    aplicarAtajo(actor, egresoId, atajo) {
      return transaccional.ejecutar(async (repos) => {
        await exigirRol(
          repos.usuarios,
          actor,
          EGRESOS.rolesQueEscriben,
          catalogo.AUT_0009,
        );
        const egreso = await egresoVigente(repos, egresoId);
        if (esFacturaDelExterior(egreso.valor.tipoComprobante)) {
          throw nuevoError(catalogo.DOM_0048, { egresoId });
        }
        await reemplazarDesglose(
          repos,
          actor,
          reloj,
          generadorId,
          egresoId,
          filasDelAtajo(atajo, egreso.valor.importe),
        );
      });
    },

    sinDetalle(egresoIds) {
      return transaccional.ejecutar(async (repos) => {
        if (egresoIds.length === 0) {
          return new Set();
        }
        const conDesglose =
          await repos.desgloseDeEgresos.conDesglose(egresoIds);
        const registros = await repos.abm("Egreso").buscarPorIds(egresoIds);
        return new Set(
          registros
            .filter(
              ({ valor }) =>
                esFacturaA(valor.tipoComprobante) && !conDesglose.has(valor.id),
            )
            .map(({ valor }) => valor.id),
        );
      });
    },
  };
}
