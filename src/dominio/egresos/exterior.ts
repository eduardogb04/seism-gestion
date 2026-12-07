/**
 * Facturas del exterior (B3, importación de servicios): el tipo de comprobante,
 * los países del prestador (lista de «CUIT país» de ARCA), el IVA de la
 * importación y el mes en que su crédito fiscal se computa. Todo en pesos.
 *
 * El `cuitPais` de cada país de la lista es el de persona jurídica de la tabla
 * «CUIT país» de ARCA; no se pudo consultar la tabla al cargarlos: el campo
 * se puede corregir en cada factura y la lista se verifica con el contador.
 */

import { desplazarMes } from "../impuestos/pesos.ts";

export const TIPO_FACTURA_DEL_EXTERIOR = "factura_exterior";

export const esFacturaDelExterior = (tipo: string | null): boolean =>
  tipo === TIPO_FACTURA_DEL_EXTERIOR;

/** Los 20 países más comunes; `cuitPais` vacío: falta cargarlo (se escribe en la factura). */
export const PAISES_DEL_EXTERIOR = [
  { valor: "estados_unidos", etiqueta: "Estados Unidos", cuitPais: "" },
  { valor: "irlanda", etiqueta: "Irlanda", cuitPais: "" },
  { valor: "paises_bajos", etiqueta: "Países Bajos", cuitPais: "" },
  { valor: "reino_unido", etiqueta: "Reino Unido", cuitPais: "" },
  { valor: "alemania", etiqueta: "Alemania", cuitPais: "" },
  { valor: "brasil", etiqueta: "Brasil", cuitPais: "" },
  { valor: "chile", etiqueta: "Chile", cuitPais: "" },
  { valor: "uruguay", etiqueta: "Uruguay", cuitPais: "" },
  { valor: "espana", etiqueta: "España", cuitPais: "" },
  { valor: "canada", etiqueta: "Canadá", cuitPais: "" },
  { valor: "singapur", etiqueta: "Singapur", cuitPais: "" },
  { valor: "india", etiqueta: "India", cuitPais: "" },
  { valor: "china", etiqueta: "China", cuitPais: "" },
  { valor: "francia", etiqueta: "Francia", cuitPais: "" },
  { valor: "suiza", etiqueta: "Suiza", cuitPais: "" },
  { valor: "luxemburgo", etiqueta: "Luxemburgo", cuitPais: "" },
  { valor: "israel", etiqueta: "Israel", cuitPais: "" },
  { valor: "mexico", etiqueta: "México", cuitPais: "" },
  { valor: "australia", etiqueta: "Australia", cuitPais: "" },
  { valor: "japon", etiqueta: "Japón", cuitPais: "" },
  { valor: "otro", etiqueta: "Otro (escribir el CUIT país)", cuitPais: "" },
] as const;

export const esPaisDelExterior = (texto: string): boolean =>
  PAISES_DEL_EXTERIOR.some(({ valor }) => valor === texto);

export const nombreDePais = (valor: string | null): string =>
  PAISES_DEL_EXTERIOR.find((p) => p.valor === valor)?.etiqueta ?? valor ?? "";

/** El CUIT país a usar: el escrito, o el de la lista. */
export const cuitPaisDe = (
  pais: string | null,
  escrito: string | null,
): string => {
  const propio = (escrito ?? "").replace(/\D/g, "");
  if (propio !== "") {
    return propio;
  }
  return PAISES_DEL_EXTERIOR.find((p) => p.valor === pais)?.cuitPais ?? "";
};

export const FORMAS_DE_IVA_IMPORTACION = [
  { valor: "vep", etiqueta: "Pagado por VEP" },
  { valor: "percibido", etiqueta: "Percibido por el banco o la tarjeta" },
] as const;

export const esFormaDeIvaImportacion = (texto: string): boolean =>
  FORMAS_DE_IVA_IMPORTACION.some(({ valor }) => valor === texto);

/**
 * El mes (`aaaa-mm`) en que se computa el crédito: el siguiente al del hecho
 * imponible, que es la fecha del comprobante o la del primer pago si fue antes.
 */
export function periodoDelCredito(
  fecha: string,
  fechaDePago: string | null,
): string {
  const hecho =
    fechaDePago !== null && fechaDePago < fecha ? fechaDePago : fecha;
  return desplazarMes(hecho.slice(0, 7), 1);
}
