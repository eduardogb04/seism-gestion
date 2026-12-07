/**
 * Retenciones y percepciones sufridas del mes (B2): lo que los clientes
 * retuvieron al pagar (cobros) y lo que los proveedores percibieron en sus
 * facturas (compras), en pesos. Es crédito a favor de SeisM para IVA e IIBB.
 */

import type { FilaDeImportacion } from "./importacion-servicios.ts";
import type { FilaDeCompra } from "./libro-compras.ts";
import { aPesos, type CambioDeComprobante, mesDelDia } from "./pesos.ts";

export interface RetencionDeCobro {
  readonly tipo: string;
  readonly jurisdiccion: string | null;
  readonly importeCentavos: bigint;
  readonly certificado: string | null;
  readonly documentoId: string | null;
}

/** Un cobro con retención; `retencionTotalCentavos` es lo que guarda el cobro. */
export interface CobroConRetencion {
  readonly cobroId: string;
  readonly facturaId: string;
  readonly facturaNumero: string;
  readonly cliente: string;
  readonly fecha: string;
  readonly moneda: string;
  readonly cambio: CambioDeComprobante | null;
  readonly retencionTotalCentavos: bigint | null;
  readonly retenciones: readonly RetencionDeCobro[];
}

export interface FilaDeRetencion {
  readonly origen: "retencion" | "percepcion";
  /** iva | ganancias | iibb | suss | otra | sin_detalle */
  readonly tipo: string;
  readonly jurisdiccion: string | null;
  readonly certificado: string | null;
  readonly contraparte: string;
  readonly fecha: string;
  readonly comprobante: string;
  readonly importe: bigint;
  readonly documentoId: string | null;
  /** A dónde lleva el enlace: la factura o el egreso. */
  readonly enlace: string;
  readonly sinTipoDeCambio: boolean;
}

export interface RetencionesDelMes {
  readonly filas: readonly FilaDeRetencion[];
  readonly retencionesIva: bigint;
  readonly percepcionesIva: bigint;
  readonly retenciones: readonly {
    readonly jurisdiccion: string | null;
    readonly centavos: bigint;
  }[];
  readonly percepcionesIibb: readonly {
    readonly jurisdiccion: string | null;
    readonly centavos: bigint;
  }[];
  readonly total: bigint;
}

export function armarRetenciones(
  cobros: readonly CobroConRetencion[],
  compras: readonly FilaDeCompra[],
  mes: string,
  importaciones: readonly FilaDeImportacion[] = [],
): RetencionesDelMes {
  const filas: FilaDeRetencion[] = [];
  for (const cobro of cobros) {
    if (mesDelDia(cobro.fecha) !== mes) {
      continue;
    }
    const detalle: RetencionDeCobro[] =
      cobro.retenciones.length > 0
        ? [...cobro.retenciones]
        : cobro.retencionTotalCentavos !== null &&
            cobro.retencionTotalCentavos > 0n
          ? [
              {
                tipo: "sin_detalle",
                jurisdiccion: null,
                importeCentavos: cobro.retencionTotalCentavos,
                certificado: null,
                documentoId: null,
              },
            ]
          : [];
    for (const r of detalle) {
      const pesos = aPesos(r.importeCentavos, cobro.moneda, cobro.cambio);
      filas.push({
        origen: "retencion",
        tipo: r.tipo,
        jurisdiccion: r.jurisdiccion,
        certificado: r.certificado,
        contraparte: cobro.cliente,
        fecha: cobro.fecha,
        comprobante: cobro.facturaNumero,
        importe: pesos ?? 0n,
        documentoId: r.documentoId,
        enlace: `/servicios/facturas/${cobro.facturaId}`,
        sinTipoDeCambio: pesos === null,
      });
    }
  }
  for (const c of compras) {
    if (c.percepcionIva !== 0n) {
      filas.push({
        origen: "percepcion",
        tipo: "iva",
        jurisdiccion: null,
        certificado: null,
        contraparte: c.proveedor,
        fecha: c.fecha,
        comprobante: c.numero,
        importe: c.percepcionIva,
        documentoId: c.comprobanteId,
        enlace: `/egresos/${c.id}`,
        sinTipoDeCambio: c.sinTipoDeCambio,
      });
    }
    for (const p of c.percepcionesIibb) {
      filas.push({
        origen: "percepcion",
        tipo: "iibb",
        jurisdiccion: p.jurisdiccion,
        certificado: null,
        contraparte: c.proveedor,
        fecha: c.fecha,
        comprobante: c.numero,
        importe: p.centavos,
        documentoId: c.comprobanteId,
        enlace: `/egresos/${c.id}`,
        sinTipoDeCambio: c.sinTipoDeCambio,
      });
    }
  }
  // La percepción RG 5617 es a cuenta de Ganancias: nunca va al IVA.
  const conPercepcion = [
    ...compras.map((c) => ({ ...c, ganancias: c.percepcionGanancias })),
    ...importaciones
      .filter((i) => i.periodo === mes)
      .map((i) => ({
        id: i.id,
        proveedor: i.proveedor,
        fecha: i.fecha,
        numero: i.numero,
        comprobanteId: i.comprobanteId,
        sinTipoDeCambio: i.sinTipoDeCambio,
        ganancias: i.percepcionGanancias,
      })),
  ];
  for (const c of conPercepcion) {
    if (c.ganancias !== 0n) {
      filas.push({
        origen: "percepcion",
        tipo: "ganancias",
        jurisdiccion: null,
        certificado: null,
        contraparte: c.proveedor,
        fecha: c.fecha,
        comprobante: c.numero,
        importe: c.ganancias,
        documentoId: c.comprobanteId,
        enlace: `/egresos/${c.id}`,
        sinTipoDeCambio: c.sinTipoDeCambio,
      });
    }
  }
  filas.sort((a, b) => a.fecha.localeCompare(b.fecha));
  const de = (origen: string, tipo: string) =>
    filas
      .filter((f) => f.origen === origen && f.tipo === tipo)
      .reduce((s, f) => s + f.importe, 0n);
  const iibb = (origen: string) =>
    filas
      .filter((f) => f.origen === origen && f.tipo === "iibb")
      .map((f) => ({ jurisdiccion: f.jurisdiccion, centavos: f.importe }));
  return {
    filas,
    retencionesIva: de("retencion", "iva"),
    percepcionesIva: de("percepcion", "iva"),
    retenciones: iibb("retencion"),
    percepcionesIibb: iibb("percepcion"),
    total: filas.reduce((s, f) => s + f.importe, 0n),
  };
}

export interface ItemParaRevisar {
  readonly texto: string;
  readonly enlace: string;
}

export interface ParaRevisar {
  readonly facturasSinNumeracion: readonly ItemParaRevisar[];
  readonly facturasSinCambio: readonly ItemParaRevisar[];
  readonly egresosASinDesglose: readonly ItemParaRevisar[];
  readonly retencionesSinDetalle: readonly ItemParaRevisar[];
  readonly retencionesIibbSinJurisdiccion: readonly ItemParaRevisar[];
  /** Facturas del exterior sin IVA ingresado (B3). */
  readonly importacionSinIva: readonly ItemParaRevisar[];
  /** Egresos del mes sin tipo de comprobante: no entran al libro. */
  readonly egresosSinTipo: number;
  readonly detalleEgresosSinTipo: readonly ItemParaRevisar[];
}
