/**
 * Facturas del exterior (B3, importación de servicios): el tipo de comprobante,
 * los países del prestador (lista de «CUIT país» de ARCA), el IVA de la
 * importación y el mes en que su crédito fiscal se computa. Todo en pesos.
 *
 * El `cuitPais` de cada país de la lista es el de persona jurídica de la tabla
 * «CUIT país» de ARCA (Tablas-Paises-F2668.xls: 50 = persona física,
 * 55 = persona jurídica). El campo se puede corregir en cada factura.
 */

import { desplazarMes } from "../impuestos/pesos.ts";

export const TIPO_FACTURA_DEL_EXTERIOR = "factura_exterior";

export const esFacturaDelExterior = (tipo: string | null): boolean =>
  tipo === TIPO_FACTURA_DEL_EXTERIOR;

/** Los 20 países más comunes, con el CUIT país de persona jurídica (prefijo 55) de la tabla de ARCA del F.2668 (07/12/2026). */
export const PAISES_DEL_EXTERIOR = [
  {
    valor: "estados_unidos",
    etiqueta: "Estados Unidos",
    cuitPais: "55000002126",
  },
  { valor: "irlanda", etiqueta: "Irlanda", cuitPais: "55000004153" },
  { valor: "paises_bajos", etiqueta: "Países Bajos", cuitPais: "55000004234" },
  { valor: "reino_unido", etiqueta: "Reino Unido", cuitPais: "55000004269" },
  { valor: "alemania", etiqueta: "Alemania", cuitPais: "55000004382" },
  { valor: "brasil", etiqueta: "Brasil", cuitPais: "55000000050" },
  { valor: "chile", etiqueta: "Chile", cuitPais: "55000000034" },
  { valor: "uruguay", etiqueta: "Uruguay", cuitPais: "55000000018" },
  { valor: "espana", etiqueta: "España", cuitPais: "55000004102" },
  { valor: "canada", etiqueta: "Canadá", cuitPais: "55000002045" },
  { valor: "singapur", etiqueta: "Singapur", cuitPais: "55000003335" },
  { valor: "india", etiqueta: "India", cuitPais: "55000003157" },
  { valor: "china", etiqueta: "China", cuitPais: "55000003106" },
  { valor: "francia", etiqueta: "Francia", cuitPais: "55000004129" },
  { valor: "suiza", etiqueta: "Suiza", cuitPais: "55000004307" },
  { valor: "luxemburgo", etiqueta: "Luxemburgo", cuitPais: "55000004196" },
  { valor: "israel", etiqueta: "Israel", cuitPais: "55000002878" },
  { valor: "mexico", etiqueta: "México", cuitPais: "55000002185" },
  { valor: "australia", etiqueta: "Australia", cuitPais: "55000004994" },
  { valor: "japon", etiqueta: "Japón", cuitPais: "55000003203" },
  { valor: "otro", etiqueta: "Otro (escribir el CUIT país)", cuitPais: "" },
] as const;

export const esPaisDelExterior = (texto: string): boolean =>
  PAISES_DEL_EXTERIOR.some(({ valor }) => valor === texto);

export const nombreDePais = (valor: string | null): string =>
  PAISES_DEL_EXTERIOR.find((p) => p.valor === valor)?.etiqueta ?? valor ?? "";

const PAISES_EN_INGLES: Readonly<Record<string, readonly string[]>> = {
  estados_unidos: ["united states", "united states of america"],
  irlanda: ["ireland"],
  paises_bajos: ["netherlands", "the netherlands"],
  reino_unido: ["united kingdom"],
  alemania: ["germany"],
  brasil: ["brazil"],
  espana: ["spain"],
  singapur: ["singapore"],
  francia: ["france"],
  suiza: ["switzerland"],
  japon: ["japan"],
};

function normalizarNombreDePais(nombre: string): string {
  return nombre.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
}

export function reconocerPaisDelExterior(texto: string): string | null {
  const nombre = normalizarNombreDePais(texto);
  return (
    PAISES_DEL_EXTERIOR.find(
      ({ valor, etiqueta }) =>
        valor !== "otro" &&
        (normalizarNombreDePais(etiqueta) === nombre ||
          PAISES_EN_INGLES[valor]?.includes(nombre)),
    )?.valor ?? null
  );
}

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
