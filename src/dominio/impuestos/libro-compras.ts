/**
 * Libro IVA Compras del mes (B2): una fila por egreso con comprobante (facturas,
 * notas y tickets; no recibos, liquidaciones ni «sin comprobante»), por su
 * período fiscal o, sin él, el mes de su fecha. Solo las facturas y notas A
 * con desglose dan crédito fiscal; las A sin desglose salen marcadas «sin
 * detalle». Las notas de crédito restan.
 */

import { numeroFiscalConGuion } from "../compartido/fiscal.ts";
import { esFacturaA } from "../egresos/desglose.ts";
import { aPesos, type CambioDeComprobante, mesDelDia } from "./pesos.ts";

export interface LineaDeDesglose {
  readonly concepto: string;
  readonly jurisdiccion: string | null;
  readonly centavos: bigint;
}

export interface EgresoDeCompra {
  readonly id: string;
  readonly fecha: string;
  readonly periodoFiscal: string | null;
  readonly tipoComprobante: string | null;
  readonly puntoVenta: number | null;
  readonly numeroFiscal: number | null;
  readonly numeroTexto: string | null;
  readonly proveedor: string;
  readonly cuit: string | null;
  readonly importeCentavos: bigint;
  readonly moneda: string;
  readonly cambio: CambioDeComprobante | null;
  readonly desglose: readonly LineaDeDesglose[];
  readonly comprobanteId: string | null;
}

export interface PercepcionDeIibb {
  readonly jurisdiccion: string | null;
  readonly centavos: bigint;
}

export interface FilaDeCompra {
  readonly id: string;
  readonly fecha: string;
  readonly periodo: string;
  readonly tipo: string;
  readonly puntoVenta: number | null;
  readonly numeroFiscal: number | null;
  readonly numero: string;
  readonly proveedor: string;
  readonly cuit: string;
  readonly neto21: bigint;
  readonly neto105: bigint;
  readonly neto27: bigint;
  readonly neto5: bigint;
  readonly neto25: bigint;
  readonly iva21: bigint;
  readonly iva105: bigint;
  readonly iva27: bigint;
  readonly iva5: bigint;
  readonly iva25: bigint;
  readonly noGravado: bigint;
  readonly exento: bigint;
  readonly percepcionIva: bigint;
  readonly percepcionesIibb: readonly PercepcionDeIibb[];
  readonly percepcionIibb: bigint;
  /** Percepción RG 5617 (Ganancias): no es IVA. */
  readonly percepcionGanancias: bigint;
  readonly impuestosInternos: bigint;
  readonly otros: bigint;
  readonly total: bigint;
  /** El crédito fiscal de IVA que da (cero si no es A o no tiene desglose). */
  readonly creditoFiscal: bigint;
  /** Factura o nota A sin desglose: no da crédito fiscal hasta cargarlo. */
  readonly sinDetalle: boolean;
  readonly sinTipoDeCambio: boolean;
  readonly sinNumeracion: boolean;
  readonly comprobanteId: string | null;
  readonly moneda: string;
  readonly cambio: CambioDeComprobante | null;
}

export interface TotalesDeCompras {
  readonly neto: bigint;
  readonly iva: bigint;
  readonly noGravado: bigint;
  readonly exento: bigint;
  readonly percepcionIva: bigint;
  readonly percepcionIibb: bigint;
  readonly percepcionGanancias: bigint;
  readonly otros: bigint;
  readonly total: bigint;
  readonly creditoFiscal: bigint;
}

export interface LibroDeCompras {
  readonly mes: string;
  readonly filas: readonly FilaDeCompra[];
  readonly totales: TotalesDeCompras;
}

const TIPOS_CON_COMPROBANTE = new Set([
  "factura_a",
  "tique_factura_a",
  "liquidacion_a",
  "resumen_bancario",
  "factura_b",
  "factura_c",
  "nc_a",
  "nc_b",
  "nc_c",
  "nd_a",
  "nd_b",
  "nd_c",
  "ticket",
]);

export const tieneComprobante = (tipo: string | null): boolean =>
  tipo !== null && TIPOS_CON_COMPROBANTE.has(tipo);

/** Las A discriminan IVA y dan crédito fiscal. */
export const esDeTipoA = (tipo: string | null): boolean =>
  esFacturaA(tipo) || tipo === "nc_a" || tipo === "nd_a";

const esNotaDeCredito = (tipo: string): boolean => tipo.startsWith("nc_");

export function periodoDeCompra(e: {
  readonly fecha: string;
  readonly periodoFiscal: string | null;
}): string {
  return e.periodoFiscal ?? mesDelDia(e.fecha);
}

function filaDe(e: EgresoDeCompra, tipo: string): FilaDeCompra {
  const signo = esNotaDeCredito(tipo) ? -1n : 1n;
  let sinTipoDeCambio = false;
  const enPesos = (centavos: bigint): bigint => {
    const pesos = aPesos(centavos, e.moneda, e.cambio);
    if (pesos === null) {
      sinTipoDeCambio = true;
      return 0n;
    }
    return pesos * signo;
  };
  const suma = (concepto: string): bigint =>
    e.desglose
      .filter((l) => l.concepto === concepto)
      .reduce((s, l) => s + enPesos(l.centavos), 0n);
  const tipoA = esDeTipoA(tipo);
  const conDesglose = e.desglose.length > 0;
  const totalSinDesglose = enPesos(e.importeCentavos);
  const iva21 = suma("iva_21");
  const iva105 = suma("iva_105");
  const iva27 = suma("iva_27");
  const iva5 = suma("iva_5");
  const iva25 = suma("iva_25");
  const porJurisdiccion = new Map<string | null, bigint>();
  for (const l of e.desglose) {
    if (l.concepto === "percepcion_iibb") {
      porJurisdiccion.set(
        l.jurisdiccion,
        (porJurisdiccion.get(l.jurisdiccion) ?? 0n) + enPesos(l.centavos),
      );
    }
  }
  const percepcionesIibb = [...porJurisdiccion].map(
    ([jurisdiccion, centavos]) => ({ jurisdiccion, centavos }),
  );
  const percepcionIibb = percepcionesIibb.reduce((s, p) => s + p.centavos, 0n);
  const sinCredito = !tipoA && !conDesglose;
  const base = {
    neto21: suma("neto_21"),
    neto105: suma("neto_105"),
    neto27: suma("neto_27"),
    neto5: suma("neto_5"),
    neto25: suma("neto_25"),
    iva21,
    iva105,
    iva27,
    iva5,
    iva25,
    noGravado: sinCredito ? totalSinDesglose : suma("no_gravado"),
    exento: suma("exento"),
    percepcionIva: suma("percepcion_iva"),
    impuestosInternos: suma("impuestos_internos"),
    percepcionGanancias: suma("percepcion_ganancias_exterior"),
    otros: suma("otros") + suma("impuesto_ley_25413"),
  };
  const total = conDesglose
    ? base.neto21 +
      base.neto105 +
      base.neto27 +
      base.neto5 +
      base.neto25 +
      iva21 +
      iva105 +
      iva27 +
      iva5 +
      iva25 +
      base.noGravado +
      base.exento +
      base.percepcionIva +
      percepcionIibb +
      base.percepcionGanancias +
      base.impuestosInternos +
      base.otros
    : totalSinDesglose;
  return {
    id: e.id,
    fecha: e.fecha,
    periodo: periodoDeCompra(e),
    tipo,
    puntoVenta: e.puntoVenta,
    numeroFiscal: e.numeroFiscal,
    numero:
      e.puntoVenta !== null && e.numeroFiscal !== null
        ? numeroFiscalConGuion(e.puntoVenta, e.numeroFiscal)
        : (e.numeroTexto ?? ""),
    proveedor: e.proveedor,
    cuit: (e.cuit ?? "").replace(/\D/g, ""),
    ...base,
    percepcionesIibb,
    percepcionIibb,
    total,
    creditoFiscal:
      tipoA && conDesglose ? iva21 + iva105 + iva27 + iva5 + iva25 : 0n,
    sinDetalle: tipoA && !conDesglose,
    sinTipoDeCambio,
    sinNumeracion: e.puntoVenta === null || e.numeroFiscal === null,
    comprobanteId: e.comprobanteId,
    moneda: e.moneda,
    cambio: e.cambio,
  };
}

export function sumarCompras(filas: readonly FilaDeCompra[]): TotalesDeCompras {
  const t = {
    neto: 0n,
    iva: 0n,
    noGravado: 0n,
    exento: 0n,
    percepcionIva: 0n,
    percepcionIibb: 0n,
    percepcionGanancias: 0n,
    otros: 0n,
    total: 0n,
    creditoFiscal: 0n,
  };
  for (const f of filas) {
    t.neto += f.neto21 + f.neto105 + f.neto27 + f.neto5 + f.neto25;
    t.iva += f.iva21 + f.iva105 + f.iva27 + f.iva5 + f.iva25;
    t.noGravado += f.noGravado;
    t.exento += f.exento;
    t.percepcionIva += f.percepcionIva;
    t.percepcionIibb += f.percepcionIibb;
    t.percepcionGanancias += f.percepcionGanancias;
    t.otros += f.impuestosInternos + f.otros;
    t.total += f.total;
    t.creditoFiscal += f.creditoFiscal;
  }
  return t;
}

export function armarLibroDeCompras(
  egresos: readonly EgresoDeCompra[],
  mes: string,
): LibroDeCompras {
  const filas: FilaDeCompra[] = [];
  for (const e of egresos) {
    if (e.tipoComprobante !== null && tieneComprobante(e.tipoComprobante)) {
      if (periodoDeCompra(e) === mes) {
        filas.push(filaDe(e, e.tipoComprobante));
      }
    }
  }
  filas.sort(
    (a, b) =>
      a.fecha.localeCompare(b.fecha) || a.numero.localeCompare(b.numero),
  );
  return { mes, filas, totales: sumarCompras(filas) };
}
