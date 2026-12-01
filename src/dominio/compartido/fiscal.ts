/**
 * Lo fiscal que comparten ventas, cobros y compras (B1, módulo contable): las
 * jurisdicciones de Ingresos Brutos, las condiciones frente al IVA y cómo se
 * compone un comprobante.
 */

/** Las 24 jurisdicciones para IIBB: valor guardado y nombre. */
export const JURISDICCIONES = [
  { valor: "caba", etiqueta: "Ciudad Autónoma de Buenos Aires" },
  { valor: "buenos_aires", etiqueta: "Buenos Aires" },
  { valor: "catamarca", etiqueta: "Catamarca" },
  { valor: "chaco", etiqueta: "Chaco" },
  { valor: "chubut", etiqueta: "Chubut" },
  { valor: "cordoba", etiqueta: "Córdoba" },
  { valor: "corrientes", etiqueta: "Corrientes" },
  { valor: "entre_rios", etiqueta: "Entre Ríos" },
  { valor: "formosa", etiqueta: "Formosa" },
  { valor: "jujuy", etiqueta: "Jujuy" },
  { valor: "la_pampa", etiqueta: "La Pampa" },
  { valor: "la_rioja", etiqueta: "La Rioja" },
  { valor: "mendoza", etiqueta: "Mendoza" },
  { valor: "misiones", etiqueta: "Misiones" },
  { valor: "neuquen", etiqueta: "Neuquén" },
  { valor: "rio_negro", etiqueta: "Río Negro" },
  { valor: "salta", etiqueta: "Salta" },
  { valor: "san_juan", etiqueta: "San Juan" },
  { valor: "san_luis", etiqueta: "San Luis" },
  { valor: "santa_cruz", etiqueta: "Santa Cruz" },
  { valor: "santa_fe", etiqueta: "Santa Fe" },
  { valor: "santiago_del_estero", etiqueta: "Santiago del Estero" },
  { valor: "tierra_del_fuego", etiqueta: "Tierra del Fuego" },
  { valor: "tucuman", etiqueta: "Tucumán" },
] as const;

export type Jurisdiccion = (typeof JURISDICCIONES)[number]["valor"];

export function esJurisdiccion(texto: string): texto is Jurisdiccion {
  return JURISDICCIONES.some(({ valor }) => valor === texto);
}

export function nombreDeJurisdiccion(valor: string): string {
  return JURISDICCIONES.find((j) => j.valor === valor)?.etiqueta ?? valor;
}

/** Las condiciones frente al IVA: las de clientes y proveedores. */
export const CONDICIONES_IVA = [
  { valor: "responsable_inscripto", etiqueta: "Responsable Inscripto" },
  { valor: "monotributo", etiqueta: "Monotributo" },
  { valor: "exento", etiqueta: "Exento" },
  { valor: "consumidor_final", etiqueta: "Consumidor Final" },
  { valor: "no_alcanzado", etiqueta: "No alcanzado" },
] as const;

/** Un `aaaa-mm` válido. */
export function esPeriodoFiscal(texto: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(texto);
}

/** El mes de un día `aaaa-mm-dd`: el período fiscal por defecto. */
export function periodoFiscalDe(dia: string): string {
  return dia.slice(0, 7);
}

/** Un punto de venta o un número de comprobante: entero positivo de a lo sumo 8 dígitos. */
export function esNumeroFiscal(valor: number, digitos: number): boolean {
  return Number.isInteger(valor) && valor > 0 && valor < 10 ** digitos;
}

/** `0003-00001234`: punto de venta de 4 dígitos y número de 8. */
export function numeroFiscalConGuion(
  puntoVenta: number,
  numero: number,
): string {
  return `${String(puntoVenta).padStart(4, "0")}-${String(numero).padStart(8, "0")}`;
}
