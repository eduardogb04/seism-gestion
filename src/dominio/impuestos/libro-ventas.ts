/**
 * Libro IVA Ventas del mes (B2): una fila por factura, nota de débito o nota
 * de crédito emitida y vigente, en pesos. Las notas de crédito restan (signo
 * negativo); los comprobantes internos (R8) y los anulados no entran.
 */

import { numeroFiscalConGuion } from "../compartido/fiscal.ts";
import { redondearMitadLejosDelCero } from "../compartido/importe.ts";
import {
  aPesos,
  type CambioDeComprobante,
  mesDelDia,
  soloDigitos,
} from "./pesos.ts";

export type TipoDeVenta = "factura" | "nota_debito" | "nota_credito";

/** Una factura como sale de la base; `netoCentavos` es el importe sin IVA, positivo. */
export interface ComprobanteDeVenta {
  readonly id: string;
  readonly tipo: string;
  readonly fecha: string;
  readonly letra: string | null;
  readonly puntoVenta: number | null;
  readonly numeroComprobante: number | null;
  /** Lo que se ve en pantalla (`A 0003-00001234`, o el número libre de antes). */
  readonly numeroTexto: string;
  readonly cliente: string;
  readonly cuit: string | null;
  readonly condicionIva: string | null;
  readonly netoCentavos: bigint;
  readonly moneda: string;
  /** En milésimas: 210 es el 21 %. */
  readonly alicuotaMilesimas: number;
  readonly cambio: CambioDeComprobante | null;
}

export interface FilaDeVenta {
  readonly id: string;
  readonly fecha: string;
  readonly tipo: TipoDeVenta;
  readonly letra: string | null;
  readonly puntoVenta: number | null;
  readonly numeroComprobante: number | null;
  readonly numero: string;
  readonly cliente: string;
  readonly cuit: string;
  readonly condicionIva: string | null;
  /** Neto sobre el que se calcula IVA (alícuota mayor que cero). */
  readonly netoGravado: bigint;
  readonly alicuotaMilesimas: number;
  readonly iva: bigint;
  /** Neto de lo que no lleva IVA (alícuota cero). */
  readonly noGravado: bigint;
  /** Neto de lo exento: la factura E (exportación). */
  readonly exento: bigint;
  readonly total: bigint;
  readonly moneda: string;
  readonly cambio: CambioDeComprobante | null;
  /** Neto + IVA en la moneda original, con el signo del comprobante. */
  readonly totalOriginal: bigint;
  /** En dólares y sin tipo de cambio: sus importes valen cero y no suman. */
  readonly sinTipoDeCambio: boolean;
  /** Sin letra, punto de venta o número: cargada antes de B1. */
  readonly sinNumeracion: boolean;
}

export interface TotalesDeVentas {
  readonly netoGravado: bigint;
  readonly iva: bigint;
  readonly noGravado: bigint;
  readonly exento: bigint;
  readonly total: bigint;
  /** Todo el neto, con o sin IVA: la base de Ingresos Brutos. */
  readonly neto: bigint;
}

export interface LibroDeVentas {
  readonly mes: string;
  readonly filas: readonly FilaDeVenta[];
  readonly totales: TotalesDeVentas;
}

const TIPOS = new Set<string>(["factura", "nota_debito", "nota_credito"]);

export const esTipoDeVenta = (tipo: string): tipo is TipoDeVenta =>
  TIPOS.has(tipo);

export function sumarVentas(filas: readonly FilaDeVenta[]): TotalesDeVentas {
  let netoGravado = 0n;
  let iva = 0n;
  let noGravado = 0n;
  let exento = 0n;
  let total = 0n;
  for (const fila of filas) {
    netoGravado += fila.netoGravado;
    iva += fila.iva;
    noGravado += fila.noGravado;
    exento += fila.exento;
    total += fila.total;
  }
  return {
    netoGravado,
    iva,
    noGravado,
    exento,
    total,
    neto: netoGravado + noGravado + exento,
  };
}

function filaDe(c: ComprobanteDeVenta, tipo: TipoDeVenta): FilaDeVenta {
  const signo = tipo === "nota_credito" ? -1n : 1n;
  const netoPesos = aPesos(c.netoCentavos, c.moneda, c.cambio);
  const neto = (netoPesos ?? 0n) * signo;
  const exportacion = c.letra === "E";
  const conIva = c.alicuotaMilesimas > 0 && !exportacion;
  const iva = conIva
    ? redondearMitadLejosDelCero(neto * BigInt(c.alicuotaMilesimas), 1000n)
    : 0n;
  const ivaOriginal = conIva
    ? redondearMitadLejosDelCero(
        c.netoCentavos * BigInt(c.alicuotaMilesimas),
        1000n,
      )
    : 0n;
  return {
    id: c.id,
    fecha: c.fecha,
    tipo,
    letra: c.letra,
    puntoVenta: c.puntoVenta,
    numeroComprobante: c.numeroComprobante,
    numero:
      c.puntoVenta !== null && c.numeroComprobante !== null
        ? `${c.letra ?? ""} ${numeroFiscalConGuion(c.puntoVenta, c.numeroComprobante)}`.trim()
        : c.numeroTexto,
    cliente: c.cliente,
    cuit: soloDigitos(c.cuit),
    condicionIva: c.condicionIva,
    netoGravado: conIva ? neto : 0n,
    alicuotaMilesimas: c.alicuotaMilesimas,
    iva,
    noGravado: !conIva && !exportacion ? neto : 0n,
    exento: exportacion ? neto : 0n,
    total: neto + iva,
    moneda: c.moneda,
    cambio: c.cambio,
    totalOriginal: signo * (c.netoCentavos + ivaOriginal),
    sinTipoDeCambio: netoPesos === null,
    sinNumeracion:
      c.letra === null || c.puntoVenta === null || c.numeroComprobante === null,
  };
}

/** El libro del mes `aaaa-mm`, por la fecha del comprobante, ordenado por fecha y número. */
export function armarLibroDeVentas(
  comprobantes: readonly ComprobanteDeVenta[],
  mes: string,
): LibroDeVentas {
  const filas = comprobantes
    .filter(
      (c) =>
        esTipoDeVenta(c.tipo) &&
        !c.numeroTexto.startsWith("CI-") &&
        mesDelDia(c.fecha) === mes,
    )
    .map((c) => filaDe(c, c.tipo as TipoDeVenta))
    .sort(
      (a, b) =>
        a.fecha.localeCompare(b.fecha) || a.numero.localeCompare(b.numero),
    );
  return { mes, filas, totales: sumarVentas(filas) };
}
