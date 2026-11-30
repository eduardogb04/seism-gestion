/** Las categorías de un gasto recurrente (R12). Una nueva es una línea más. */

export const CATEGORIAS_DE_GASTO = [
  { valor: "servicio", etiqueta: "Servicios: luz, gas, internet" },
  { valor: "alquiler_equipo", etiqueta: "Alquiler de equipos" },
  { valor: "alquiler_vehiculo", etiqueta: "Alquiler de vehículos" },
  { valor: "alquiler_oficina", etiqueta: "Alquiler de oficina" },
  { valor: "seguro", etiqueta: "Seguros" },
  { valor: "impuesto", etiqueta: "Impuestos" },
  { valor: "abono", etiqueta: "Abonos y software" },
  { valor: "otro", etiqueta: "Otros" },
] as const;
