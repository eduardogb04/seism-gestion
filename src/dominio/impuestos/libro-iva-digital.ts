/**
 * Libro IVA Digital (RG 4597, mismo diseño de registro que el CITI): cuatro
 * archivos de texto de ancho fijo. Numéricos a la derecha con ceros, texto a
 * la izquierda con espacios (sin acentos), importes en pesos sin coma con dos
 * decimales implícitos y siempre positivos (la nota de crédito lo dice por su
 * tipo de comprobante).
 *
 * - ventas comprobantes: 266 caracteres · ventas alícuotas: 62
 * - compras comprobantes: 325 caracteres · compras alícuotas: 84
 *
 * Es un archivo para que el contador lo importe: se valida con él la primera vez.
 */

import { redondearMitadLejosDelCero } from "../compartido/importe.ts";
import type { FilaDeCompra } from "./libro-compras.ts";
import type { FilaDeVenta } from "./libro-ventas.ts";

export const LARGO_VENTAS_COMPROBANTES = 266;
export const LARGO_VENTAS_ALICUOTAS = 62;
export const LARGO_COMPRAS_COMPROBANTES = 325;
export const LARGO_COMPRAS_ALICUOTAS = 84;

const TIPOS_DE_VENTA: Record<string, Record<string, string>> = {
  factura: { A: "001", B: "006", E: "019" },
  nota_debito: { A: "002", B: "007", E: "020" },
  nota_credito: { A: "003", B: "008", E: "021" },
};

const TIPOS_DE_COMPRA: Record<string, string> = {
  factura_a: "001",
  tique_factura_a: "081",
  liquidacion_a: "063",
  resumen_bancario: "039", // A verificar con contaduría.
  nd_a: "002",
  nc_a: "003",
  factura_b: "006",
  nd_b: "007",
  nc_b: "008",
  factura_c: "011",
  nd_c: "012",
  nc_c: "013",
  ticket: "083",
};

/** Código ARCA del comprobante emitido, o `null` si no hay letra. */
export function codigoDeTipoVenta(
  tipo: string,
  letra: string | null,
): string | null {
  return (letra === null ? null : TIPOS_DE_VENTA[tipo]?.[letra]) ?? null;
}

export function codigoDeTipoCompra(tipo: string): string | null {
  return TIPOS_DE_COMPRA[tipo] ?? null;
}

/** Códigos de alícuota de IVA de ARCA. */
const CODIGO_DE_ALICUOTA: Record<number, string> = {
  0: "0003",
  105: "0004",
  210: "0005",
  270: "0006",
  50: "0008",
  25: "0009",
};

/** Número a la derecha con ceros; si no entra, queda con sus últimos dígitos. */
export function numerico(valor: bigint | number, largo: number): string {
  const texto = (typeof valor === "bigint" ? valor : BigInt(valor)).toString();
  return texto.padStart(largo, "0").slice(-largo);
}

/** Texto a la izquierda, sin acentos ni caracteres raros, rellenado con espacios y recortado. */
export function alfanumerico(texto: string, largo: number): string {
  const limpio = texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\x20-\x7e]/g, " ")
    .trim();
  return limpio.padEnd(largo, " ").slice(0, largo);
}

const importe = (centavos: bigint, largo = 15): string =>
  numerico(centavos < 0n ? -centavos : centavos, largo);

/** Fecha `aaaa-mm-dd` como `aaaammdd`. */
const fechaCorta = (dia: string): string => dia.replaceAll("-", "");

/** Moneda y tipo de cambio (4 enteros y 6 decimales) del comprobante. */
function monedaYCambio(
  moneda: string,
  cambio: { numerador: bigint; denominador: bigint } | null,
): string {
  if (moneda === "ARS" || cambio === null) {
    return "PES0001000000";
  }
  const valor = redondearMitadLejosDelCero(
    cambio.numerador * 1_000_000n,
    cambio.denominador,
  );
  return `DOL${numerico(valor, 10)}`;
}

function documento(cuit: string): { codigo: string; numero: string } {
  return cuit.length === 11
    ? { codigo: "80", numero: cuit }
    : { codigo: "99", numero: "0" };
}

export interface Omitido {
  readonly libro: "ventas" | "compras";
  readonly referencia: string;
  readonly motivo: string;
}

export interface LibroIvaDigital {
  readonly ventasComprobantes: string;
  readonly ventasAlicuotas: string;
  readonly comprasComprobantes: string;
  readonly comprasAlicuotas: string;
  /** Lo que no se pudo escribir (y por qué). */
  readonly omitidos: readonly Omitido[];
}

function lineaDeVentaComprobante(
  f: FilaDeVenta,
  tipo: string,
  alicuotas: number,
  operacion: string,
): string {
  const doc = documento(f.cuit);
  const linea =
    fechaCorta(f.fecha) +
    tipo +
    numerico(f.puntoVenta ?? 0, 5) +
    numerico(f.numeroComprobante ?? 0, 20) +
    numerico(f.numeroComprobante ?? 0, 20) +
    doc.codigo +
    numerico(doc.numero === "0" ? 0n : BigInt(doc.numero), 20) +
    alfanumerico(f.cliente, 30) +
    importe(f.total) +
    importe(f.noGravado) +
    importe(0n) +
    importe(f.exento) +
    importe(0n) +
    importe(0n) +
    importe(0n) +
    importe(0n) +
    monedaYCambio(f.moneda, f.cambio) +
    String(alicuotas) +
    operacion +
    importe(0n) +
    "00000000";
  return linea;
}

function lineaDeCompraComprobante(
  f: FilaDeCompra,
  tipo: string,
  alicuotas: number,
  operacion: string,
): string {
  const doc = documento(f.cuit);
  return (
    fechaCorta(f.fecha) +
    tipo +
    numerico(f.puntoVenta ?? 0, 5) +
    numerico(f.numeroFiscal ?? 0, 20) +
    " ".repeat(16) +
    doc.codigo +
    numerico(doc.numero === "0" ? 0n : BigInt(doc.numero), 20) +
    alfanumerico(f.proveedor, 30) +
    importe(f.total) +
    importe(f.noGravado) +
    importe(f.exento) +
    importe(f.percepcionIva) +
    importe(0n) +
    importe(f.percepcionIibb) +
    importe(0n) +
    importe(f.impuestosInternos) +
    monedaYCambio(f.moneda, f.cambio) +
    String(alicuotas) +
    operacion +
    importe(f.creditoFiscal) +
    importe(f.otros) +
    "0".repeat(11) +
    " ".repeat(30) +
    importe(0n)
  );
}

export function armarLibroIvaDigital(
  ventas: readonly FilaDeVenta[],
  compras: readonly FilaDeCompra[],
): LibroIvaDigital {
  const omitidos: Omitido[] = [];
  const vc: string[] = [];
  const va: string[] = [];
  for (const f of ventas) {
    const tipo = codigoDeTipoVenta(f.tipo, f.letra);
    if (
      tipo === null ||
      f.puntoVenta === null ||
      f.numeroComprobante === null
    ) {
      omitidos.push({
        libro: "ventas",
        referencia: f.numero,
        motivo: "sin letra, punto de venta o número",
      });
      continue;
    }
    if (f.sinTipoDeCambio) {
      omitidos.push({
        libro: "ventas",
        referencia: f.numero,
        motivo: "en dólares sin tipo de cambio",
      });
      continue;
    }
    const gravado = f.netoGravado !== 0n || f.iva !== 0n;
    const codigoAlicuota = CODIGO_DE_ALICUOTA[f.alicuotaMilesimas];
    if (gravado && codigoAlicuota === undefined) {
      omitidos.push({
        libro: "ventas",
        referencia: f.numero,
        motivo: `alícuota sin código de ARCA (${f.alicuotaMilesimas})`,
      });
      continue;
    }
    const operacion = gravado
      ? "0"
      : f.letra === "E"
        ? "X"
        : f.exento !== 0n
          ? "E"
          : "N";
    vc.push(lineaDeVentaComprobante(f, tipo, gravado ? 1 : 0, operacion));
    if (gravado && codigoAlicuota !== undefined) {
      va.push(
        tipo +
          numerico(f.puntoVenta, 5) +
          numerico(f.numeroComprobante, 20) +
          importe(f.netoGravado) +
          codigoAlicuota +
          importe(f.iva),
      );
    }
  }
  const cc: string[] = [];
  const ca: string[] = [];
  for (const f of compras) {
    const tipo = codigoDeTipoCompra(f.tipo);
    if (tipo === null || f.puntoVenta === null || f.numeroFiscal === null) {
      omitidos.push({
        libro: "compras",
        referencia: `${f.proveedor} ${f.numero}`.trim(),
        motivo: "sin punto de venta o número",
      });
      continue;
    }
    if (f.sinDetalle || f.sinTipoDeCambio) {
      omitidos.push({
        libro: "compras",
        referencia: `${f.proveedor} ${f.numero}`.trim(),
        motivo: f.sinDetalle
          ? "factura A sin desglose"
          : "en dólares sin tipo de cambio",
      });
      continue;
    }
    const doc = documento(f.cuit);
    const lineas = [
      { neto: f.neto21, iva: f.iva21, codigo: "0005" },
      { neto: f.neto105, iva: f.iva105, codigo: "0004" },
      { neto: f.neto27, iva: f.iva27, codigo: "0006" },
      { neto: f.neto5, iva: f.iva5, codigo: "0008" },
      { neto: f.neto25, iva: f.iva25, codigo: "0009" },
    ].filter((l) => l.neto !== 0n || l.iva !== 0n);
    const operacion =
      lineas.length > 0
        ? "0"
        : f.exento !== 0n && f.noGravado === 0n
          ? "E"
          : "N";
    cc.push(lineaDeCompraComprobante(f, tipo, lineas.length, operacion));
    for (const l of lineas) {
      ca.push(
        tipo +
          numerico(f.puntoVenta, 5) +
          numerico(f.numeroFiscal, 20) +
          doc.codigo +
          numerico(doc.numero === "0" ? 0n : BigInt(doc.numero), 20) +
          importe(l.neto) +
          l.codigo +
          importe(l.iva),
      );
    }
  }
  const unir = (lineas: readonly string[]) =>
    lineas.length === 0 ? "" : `${lineas.join("\r\n")}\r\n`;
  return {
    ventasComprobantes: unir(vc),
    ventasAlicuotas: unir(va),
    comprasComprobantes: unir(cc),
    comprasAlicuotas: unir(ca),
    omitidos,
  };
}
