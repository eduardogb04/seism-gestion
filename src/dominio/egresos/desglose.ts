/**
 * El detalle fiscal de un egreso (B1): el tipo de comprobante del proveedor y
 * el desglose del importe (neto por alícuota, IVA, percepciones, otros). Las
 * reglas de plata son dos y se prueban acá:
 *
 * - si hay desglose, su suma es **exactamente** el importe del egreso;
 * - el IVA de cada alícuota no difiere del neto por la alícuota en más de $1
 *   (redondeo del proveedor).
 *
 * Todo en centavos (`bigint`), en la moneda del egreso. El redondeo es el único
 * del dominio (`redondearMitadLejosDelCero`).
 */

import {
  crearImporte,
  formatearImporte,
  type Importe,
  type Moneda,
  redondearMitadLejosDelCero,
} from "../compartido/importe.ts";

export const TIPOS_DE_COMPROBANTE_EGRESO = [
  { valor: "factura_a", etiqueta: "Factura A" },
  { valor: "factura_b", etiqueta: "Factura B" },
  { valor: "factura_c", etiqueta: "Factura C" },
  { valor: "nc_a", etiqueta: "Nota de crédito A" },
  { valor: "nc_b", etiqueta: "Nota de crédito B" },
  { valor: "nc_c", etiqueta: "Nota de crédito C" },
  { valor: "nd_a", etiqueta: "Nota de débito A" },
  { valor: "nd_b", etiqueta: "Nota de débito B" },
  { valor: "nd_c", etiqueta: "Nota de débito C" },
  { valor: "ticket", etiqueta: "Ticket" },
  { valor: "tique_factura_a", etiqueta: "Tique factura A" },
  { valor: "liquidacion_a", etiqueta: "Liquidación A" },
  { valor: "resumen_bancario", etiqueta: "Resumen bancario" },
  { valor: "recibo", etiqueta: "Recibo" },
  { valor: "liquidacion", etiqueta: "Liquidación" },
  { valor: "factura_exterior", etiqueta: "Factura del exterior" },
  { valor: "sin_comprobante", etiqueta: "Sin comprobante" },
] as const;

export type TipoDeComprobanteEgreso =
  (typeof TIPOS_DE_COMPROBANTE_EGRESO)[number]["valor"];

export function esTipoDeComprobanteEgreso(
  texto: string,
): texto is TipoDeComprobanteEgreso {
  return TIPOS_DE_COMPROBANTE_EGRESO.some(({ valor }) => valor === texto);
}

export function nombreDeTipoDeComprobanteEgreso(valor: string): string {
  return (
    TIPOS_DE_COMPROBANTE_EGRESO.find((t) => t.valor === valor)?.etiqueta ??
    valor
  );
}

/**
 * Los comprobantes fiscales que tienen que quedar con su archivo: facturas,
 * tiques, notas de crédito y de débito y la liquidación A. No el recibo, el
 * resumen bancario, la liquidación genérica ni «sin comprobante».
 */
export const TIPOS_QUE_PIDEN_ARCHIVO: readonly TipoDeComprobanteEgreso[] = [
  "factura_a",
  "factura_b",
  "factura_c",
  "factura_exterior",
  "nc_a",
  "nc_b",
  "nc_c",
  "nd_a",
  "nd_b",
  "nd_c",
  "ticket",
  "tique_factura_a",
  "liquidacion_a",
];

/** ¿Un egreso de este tipo tiene que tener el archivo del comprobante? */
export function pideArchivoDelComprobante(tipo: string | null): boolean {
  return TIPOS_QUE_PIDEN_ARCHIVO.some((valor) => valor === tipo);
}

/** Factura, tique factura, liquidación A y resumen bancario dan crédito fiscal. */
export function esFacturaA(tipo: string | null): boolean {
  return (
    tipo === "factura_a" ||
    tipo === "tique_factura_a" ||
    tipo === "liquidacion_a" ||
    tipo === "resumen_bancario"
  );
}

export const CONCEPTOS_DE_DESGLOSE = [
  { valor: "neto_21", etiqueta: "Neto gravado 21 %" },
  { valor: "neto_105", etiqueta: "Neto gravado 10,5 %" },
  { valor: "neto_27", etiqueta: "Neto gravado 27 %" },
  { valor: "neto_5", etiqueta: "Neto gravado 5 %" },
  { valor: "neto_25", etiqueta: "Neto gravado 2,5 %" },
  { valor: "no_gravado", etiqueta: "No gravado" },
  { valor: "exento", etiqueta: "Exento" },
  { valor: "iva_21", etiqueta: "IVA 21 %" },
  { valor: "iva_105", etiqueta: "IVA 10,5 %" },
  { valor: "iva_27", etiqueta: "IVA 27 %" },
  { valor: "iva_5", etiqueta: "IVA 5 %" },
  { valor: "iva_25", etiqueta: "IVA 2,5 %" },
  { valor: "percepcion_iva", etiqueta: "Percepción de IVA" },
  { valor: "percepcion_iibb", etiqueta: "Percepción de Ingresos Brutos" },
  {
    valor: "percepcion_ganancias_exterior",
    etiqueta: "Percepción Ganancias exterior",
  },
  { valor: "impuestos_internos", etiqueta: "Impuestos internos" },
  {
    valor: "impuesto_ley_25413",
    etiqueta: "Impuesto a los débitos y créditos (ley 25.413)",
  },
  { valor: "otros", etiqueta: "Otros" },
] as const;

export type ConceptoDeDesglose =
  (typeof CONCEPTOS_DE_DESGLOSE)[number]["valor"];

export function esConceptoDeDesglose(
  texto: string,
): texto is ConceptoDeDesglose {
  return CONCEPTOS_DE_DESGLOSE.some(({ valor }) => valor === texto);
}

export function nombreDeConcepto(valor: string): string {
  return (
    CONCEPTOS_DE_DESGLOSE.find((c) => c.valor === valor)?.etiqueta ?? valor
  );
}

/** La jurisdicción solo corresponde a la percepción de Ingresos Brutos. */
export function conceptoConJurisdiccion(concepto: ConceptoDeDesglose): boolean {
  return concepto === "percepcion_iibb";
}

/** Una línea del desglose. */
export type FilaDeDesglose = {
  readonly concepto: ConceptoDeDesglose;
  readonly jurisdiccion: string | null;
  readonly centavos: bigint;
};

/** Cada alícuota con su neto, su IVA y su valor en milésimas. */
const ALICUOTAS = [
  { neto: "neto_21", iva: "iva_21", milesimas: 210n, nombre: "21 %" },
  { neto: "neto_105", iva: "iva_105", milesimas: 105n, nombre: "10,5 %" },
  { neto: "neto_27", iva: "iva_27", milesimas: 270n, nombre: "27 %" },
  { neto: "neto_5", iva: "iva_5", milesimas: 50n, nombre: "5 %" },
  { neto: "neto_25", iva: "iva_25", milesimas: 25n, nombre: "2,5 %" },
] as const;

/** La tolerancia entre el IVA cargado y el calculado: un peso (por el redondeo del proveedor). */
const TOLERANCIA_CENTAVOS = 100n;

const sumaDe = (filas: readonly FilaDeDesglose[], concepto: string): bigint =>
  filas
    .filter((fila) => fila.concepto === concepto)
    .reduce((suma, { centavos }) => suma + centavos, 0n);

/**
 * Lo que está mal en un desglose (vacío: está bien o no hay desglose). Un
 * egreso sin desglose es válido: es «sin detalle fiscal».
 */
export function erroresDeDesglose(
  total: Importe<Moneda>,
  filas: readonly FilaDeDesglose[],
): readonly string[] {
  if (filas.length === 0) {
    return [];
  }
  const errores: string[] = [];
  if (filas.some(({ centavos }) => centavos <= 0n)) {
    errores.push("Cada importe del desglose tiene que ser mayor que cero.");
  }
  if (
    filas.some(
      ({ concepto, jurisdiccion }) =>
        conceptoConJurisdiccion(concepto) && jurisdiccion === null,
    )
  ) {
    errores.push("La percepción de Ingresos Brutos lleva su jurisdicción.");
  }
  const suma = filas.reduce((parcial, { centavos }) => parcial + centavos, 0n);
  if (suma !== total.centavos) {
    errores.push(
      `La suma del desglose (${formatearImporte(crearImporte(suma, total.moneda))}) no es igual al total del egreso (${formatearImporte(total)}).`,
    );
  }
  for (const { neto, iva, milesimas, nombre } of ALICUOTAS) {
    const base = sumaDe(filas, neto);
    const cargado = sumaDe(filas, iva);
    const esperado = redondearMitadLejosDelCero(base * milesimas, 1000n);
    const diferencia =
      cargado > esperado ? cargado - esperado : esperado - cargado;
    // Un peso o el 2 % del IVA esperado, lo que sea mayor (redondeos del proveedor).
    const tolerancia =
      esperado / 50n > TOLERANCIA_CENTAVOS
        ? esperado / 50n
        : TOLERANCIA_CENTAVOS;
    if (diferencia > tolerancia) {
      errores.push(
        `El IVA ${nombre} (${formatearImporte(crearImporte(cargado, total.moneda))}) no coincide con el neto por ${nombre} (${formatearImporte(crearImporte(esperado, total.moneda))}).`,
      );
    }
  }
  return errores;
}

/** El crédito fiscal de IVA del desglose: la suma de sus líneas de IVA. */
export function creditoFiscalIva(filas: readonly FilaDeDesglose[]): bigint {
  return ALICUOTAS.reduce((suma, { iva }) => suma + sumaDe(filas, iva), 0n);
}

/**
 * Atajo «Factura A» a la alícuota dada: el total incluye el IVA, así que
 * neto = total / (1 + alícuota) y el IVA es el resto: la suma da el total
 * exacto y el IVA queda a lo sumo a un centavo del neto por la alícuota.
 */
export function atajoFacturaA(
  total: Importe<Moneda>,
  alicuota: "21" | "10,5",
): readonly FilaDeDesglose[] {
  const [neto, iva, milesimas] =
    alicuota === "21"
      ? (["neto_21", "iva_21", 210n] as const)
      : (["neto_105", "iva_105", 105n] as const);
  const base = redondearMitadLejosDelCero(
    total.centavos * 1000n,
    1000n + milesimas,
  );
  return [
    { concepto: neto, jurisdiccion: null, centavos: base },
    { concepto: iva, jurisdiccion: null, centavos: total.centavos - base },
  ];
}

/** Atajo «Factura B/C o ticket»: todo no gravado, sin crédito fiscal. */
export function atajoSinCredito(
  total: Importe<Moneda>,
): readonly FilaDeDesglose[] {
  return [
    { concepto: "no_gravado", jurisdiccion: null, centavos: total.centavos },
  ];
}
