export const PESTANAS = [
  ["resumen", "Resumen"],
  ["ventas", "Ventas"],
  ["compras", "Compras"],
  ["arca", "Cruce con ARCA"],
  ["iva", "IVA"],
  ["iibb", "IIBB"],
  ["retenciones", "Retenciones"],
] as const;

export type Pestana = (typeof PESTANAS)[number][0];

export const esPestana = (valor: string): valor is Pestana =>
  PESTANAS.some(([clave]) => clave === valor);

/** La pantalla de Impuestos en un mes y pestaña. */
export const rutaDe = (mes: string, ver: Pestana) =>
  `/impuestos?mes=${mes}&ver=${ver}`;

/** Un exporte del mes. */
export const rutaDeExporte = (
  mes: string,
  que: "excel" | "libro-iva" | "zip" | "faltantes-arca",
) => `/impuestos/exportar?mes=${mes}&que=${que}`;
