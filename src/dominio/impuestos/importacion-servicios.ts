/**
 * Importación de servicios (B3): las facturas del exterior del mes. No van en
 * el Libro IVA Compras ni en su TXT: el crédito fiscal que dan (el IVA que
 * SeisM ingresó por VEP o que percibió el banco) se computa en el **mes
 * siguiente** al del hecho imponible y se carga a mano en el concepto «Crédito
 * Fiscal por Importación de Servicios» del Libro IVA Digital, con 16 datos.
 */

import {
  cuitPaisDe,
  nombreDePais,
  periodoDelCredito,
} from "../egresos/exterior.ts";
import type { LineaDeDesglose } from "./libro-compras.ts";
import { aPesos, type CambioDeComprobante, mesDelDia } from "./pesos.ts";

export interface EgresoDeImportacion {
  readonly id: string;
  readonly fecha: string;
  readonly periodoFiscal: string | null;
  /** El primer pago vigente, si hay. */
  readonly fechaDePago: string | null;
  readonly concepto: string;
  readonly numeroTexto: string | null;
  readonly proveedor: string;
  readonly importeCentavos: bigint;
  readonly moneda: string;
  readonly cambio: CambioDeComprobante | null;
  readonly desglose: readonly LineaDeDesglose[];
  readonly comprobanteId: string | null;
  readonly pais: string | null;
  readonly cuitPais: string | null;
  readonly nif: string | null;
  readonly ivaForma: string | null;
  readonly ivaFecha: string | null;
  /** En pesos. */
  readonly ivaImporteCentavos: bigint | null;
  readonly ivaCuitEntidad: string | null;
  readonly ivaReferencia: string | null;
  /** En pesos; si falta, el importe ingresado. */
  readonly creditoCentavos: bigint | null;
}

export interface FilaDeImportacion {
  readonly id: string;
  /** El mes en que se computa el crédito. */
  readonly periodoCredito: string;
  /** El mes del comprobante (para la percepción de Ganancias). */
  readonly periodo: string;
  readonly tipo: string;
  readonly descripcion: string;
  readonly numero: string;
  readonly fecha: string;
  readonly montoOriginal: bigint;
  readonly moneda: string;
  readonly codigoMoneda: string;
  readonly cambio: CambioDeComprobante | null;
  readonly cuitPais: string;
  readonly nif: string;
  readonly proveedor: string;
  readonly alicuotaMilesimas: number;
  readonly fechaIngreso: string;
  readonly montoIngresado: bigint;
  readonly creditoComputable: bigint;
  readonly cuitEntidad: string;
  readonly referenciaPago: string;
  readonly percepcionGanancias: bigint;
  /** Falta el VEP o la percepción: no hay crédito. */
  readonly sinIva: boolean;
  readonly sinTipoDeCambio: boolean;
  readonly comprobanteId: string | null;
}

export interface LibroDeImportacion {
  readonly mes: string;
  readonly filas: readonly FilaDeImportacion[];
  readonly creditoFiscal: bigint;
}

const CODIGO_DE_MONEDA: Record<string, string> = { ARS: "PES", USD: "DOL" };

function filaDe(e: EgresoDeImportacion): FilaDeImportacion {
  const percepcion = e.desglose
    .filter((l) => l.concepto === "percepcion_ganancias_exterior")
    .reduce((s, l) => s + l.centavos, 0n);
  const percepcionPesos = aPesos(percepcion, e.moneda, e.cambio);
  const ingresado = e.ivaImporteCentavos ?? 0n;
  const credito = e.ivaForma === null ? 0n : (e.creditoCentavos ?? ingresado);
  return {
    id: e.id,
    periodoCredito: periodoDelCredito(e.fecha, e.fechaDePago),
    periodo: e.periodoFiscal ?? mesDelDia(e.fecha),
    tipo: "Factura del exterior",
    descripcion: e.concepto,
    numero: e.numeroTexto ?? "",
    fecha: e.fecha,
    montoOriginal: e.importeCentavos,
    moneda: e.moneda,
    codigoMoneda: CODIGO_DE_MONEDA[e.moneda] ?? e.moneda,
    cambio: e.moneda === "ARS" ? null : e.cambio,
    cuitPais: cuitPaisDe(e.pais, e.cuitPais),
    nif: e.nif ?? "",
    proveedor: e.proveedor !== "" ? e.proveedor : nombreDePais(e.pais),
    alicuotaMilesimas: 210,
    fechaIngreso: e.ivaFecha ?? "",
    montoIngresado: ingresado,
    creditoComputable: credito,
    cuitEntidad: (e.ivaCuitEntidad ?? "").replace(/\D/g, ""),
    referenciaPago: e.ivaReferencia ?? "",
    percepcionGanancias: percepcionPesos ?? 0n,
    sinIva: e.ivaForma === null,
    sinTipoDeCambio: percepcionPesos === null,
    comprobanteId: e.comprobanteId,
  };
}

/** Todas las facturas del exterior, ordenadas, con su mes de crédito. */
export function filasDeImportacion(
  egresos: readonly EgresoDeImportacion[],
): readonly FilaDeImportacion[] {
  return egresos
    .map(filaDe)
    .sort(
      (a, b) =>
        a.fecha.localeCompare(b.fecha) || a.numero.localeCompare(b.numero),
    );
}

/** Las del mes: las que computan su crédito en `mes`. */
export function armarImportacion(
  filas: readonly FilaDeImportacion[],
  mes: string,
): LibroDeImportacion {
  const delMes = filas.filter((f) => f.periodoCredito === mes);
  return {
    mes,
    filas: delMes,
    creditoFiscal: delMes.reduce((s, f) => s + f.creditoComputable, 0n),
  };
}

/** Las 16 columnas de la hoja, en el orden del Libro IVA Digital. */
export const COLUMNAS_DE_IMPORTACION = [
  "Tipo de comprobante",
  "Descripción",
  "Identificación del comprobante",
  "Fecha de la operación",
  "Monto en moneda original",
  "Código de moneda",
  "Tipo de cambio",
  "CUIT país del prestador",
  "NIF del prestador",
  "Denominación del prestador",
  "Alícuota",
  "Fecha de ingreso del impuesto",
  "Monto ingresado",
  "Impuesto computable",
  "CUIT de la entidad de pago",
  "Identificación del pago / liquidación / constancia",
] as const;
