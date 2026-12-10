/**
 * El nombre del documento de un egreso: al asociarle un archivo (desde la
 * pantalla, el conector o cualquier otro camino) el sistema lo renombra para
 * que se encuentre solo:
 *
 * - con número fiscal: `<Tipo> <PPPP-NNNNNNNN> <Proveedor>.<ext>`
 *   (`Factura A 0045-00012493 Geogas S.R.L..jpg`);
 * - sin número fiscal: `<Concepto> <aaaa-mm-dd>.<ext>`.
 *
 * Sin caracteres que un sistema de archivos no acepte, hasta 150 caracteres,
 * con la extensión del archivo original.
 */

import { nombreDeTipoDeComprobanteEgreso } from "../egresos/desglose.ts";

export const LARGO_MAXIMO_DE_NOMBRE_DE_COMPROBANTE = 150;

export type DatosDelComprobante = {
  readonly tipoComprobante: string | null;
  readonly puntoVenta: number | null;
  readonly numeroComprobanteFiscal: number | null;
  /** La razón social del proveedor, si el egreso tiene. */
  readonly proveedor: string | null;
  readonly concepto: string;
  /** `aaaa-mm-dd`. */
  readonly fecha: string;
};

/** Caracteres que Windows, macOS o Linux no aceptan en un nombre de archivo, y los de control. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: justamente se sacan
const INVALIDOS = /[<>:"/\\|?*\u0000-\u001f\u007f]+/g;

function limpio(texto: string): string {
  return texto.replace(INVALIDOS, " ").replace(/\s+/g, " ").trim();
}

/** La extensión del original en minúsculas (`.jpg`), o nada si no tiene. */
function extensionDe(nombreOriginal: string): string {
  const punto = nombreOriginal.lastIndexOf(".");
  const extension = punto > 0 ? limpio(nombreOriginal.slice(punto + 1)) : "";
  return extension === "" || extension.includes(" ")
    ? ""
    : `.${extension.toLowerCase()}`;
}

export function nombreDeComprobante(
  datos: DatosDelComprobante,
  nombreOriginal: string,
): string {
  const { tipoComprobante, puntoVenta, numeroComprobanteFiscal } = datos;
  const conNumero =
    tipoComprobante !== null &&
    tipoComprobante !== "sin_comprobante" &&
    puntoVenta !== null &&
    numeroComprobanteFiscal !== null;
  const partes = conNumero
    ? [
        nombreDeTipoDeComprobanteEgreso(tipoComprobante),
        `${String(puntoVenta).padStart(4, "0")}-${String(numeroComprobanteFiscal).padStart(8, "0")}`,
        datos.proveedor ?? "",
      ]
    : [datos.concepto, datos.fecha];
  const extension = extensionDe(nombreOriginal);
  const base =
    limpio(partes.map(limpio).join(" ")) ||
    limpio(datos.fecha) ||
    "Comprobante";
  const recortada = base
    .slice(0, LARGO_MAXIMO_DE_NOMBRE_DE_COMPROBANTE - extension.length)
    .trimEnd();
  return `${recortada}${extension}`;
}
