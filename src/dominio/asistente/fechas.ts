/** Las cuentas de calendario que necesita el asistente, sin `Date` (A2). */

const DIAS = [
  "domingo",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
] as const;

const DESPLAZAMIENTO = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4] as const;

/** El día de la semana de una fecha civil (algoritmo de Sakamoto). */
export function diaDeLaSemana(anio: number, mes: number, dia: number): string {
  const y = mes < 3 ? anio - 1 : anio;
  const indice =
    (y +
      Math.floor(y / 4) -
      Math.floor(y / 100) +
      Math.floor(y / 400) +
      (DESPLAZAMIENTO[mes - 1] ?? 0) +
      dia) %
    7;
  return DIAS[indice] ?? "";
}
