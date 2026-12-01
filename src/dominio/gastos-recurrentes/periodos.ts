/**
 * Gastos recurrentes (R12): a qué períodos les toca un egreso y cuándo vence
 * cada uno. Todo con texto `aaaa-mm-dd` / `aaaa-mm`: el dominio no usa `Date`.
 */

export const FRECUENCIAS = [
  { valor: "mensual", etiqueta: "Mensual", cadaMeses: 1 },
  { valor: "bimestral", etiqueta: "Bimestral", cadaMeses: 2 },
  { valor: "trimestral", etiqueta: "Trimestral", cadaMeses: 3 },
  { valor: "anual", etiqueta: "Anual", cadaMeses: 12 },
] as const;

const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
] as const;

/** Cada cuántos meses cae un período; una frecuencia desconocida cuenta como mensual. */
export function cadaMeses(frecuencia: string): number {
  return FRECUENCIAS.find(({ valor }) => valor === frecuencia)?.cadaMeses ?? 1;
}

function partes(texto: string): { anio: number; mes: number } {
  const [anio = 0, mes = 1] = texto.slice(0, 7).split("-").map(Number);
  return { anio, mes };
}

/** `aaaa-mm` de un año y un mes (1 a 12). */
function periodoDe(anio: number, mes: number): string {
  return `${String(anio).padStart(4, "0")}-${String(mes).padStart(2, "0")}`;
}

/** Los meses corridos desde el año 0: para contar de a `cadaMeses` sin pensar en años. */
function mesesCorridos(periodo: string): number {
  const { anio, mes } = partes(periodo);
  return anio * 12 + (mes - 1);
}

function deMesesCorridos(total: number): string {
  return periodoDe(Math.floor(total / 12), (total % 12) + 1);
}

export function ultimoDiaDelMes(anio: number, mes: number): number {
  if (mes === 2) {
    const bisiesto = (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0;
    return bisiesto ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(mes) ? 30 : 31;
}

/** El día de vencimiento dentro de un período; si el mes no lo tiene, su último día. */
export function vencimientoDelPeriodo(periodo: string, dia: number): string {
  const { anio, mes } = partes(periodo);
  const real = Math.min(Math.max(dia, 1), ultimoDiaDelMes(anio, mes));
  return `${periodo}-${String(real).padStart(2, "0")}`;
}

/** «noviembre 2026». */
export function nombreDelPeriodo(periodo: string): string {
  const { anio, mes } = partes(periodo);
  return `${MESES[mes - 1] ?? ""} ${anio}`;
}

export type VigenciaDeGasto = {
  /** `aaaa-mm-dd`. */
  readonly desde: string;
  /** `aaaa-mm-dd` o `null`: sin fin. */
  readonly hasta: string | null;
  readonly frecuencia: string;
};

/**
 * Los períodos (`aaaa-mm`) que le tocan al gasto desde el mes de `desde` hasta
 * el mes de `hoy` inclusive, sin pasar el mes de `hasta`: cada 1, 2, 3 o 12
 * meses contados desde el mes de `desde`.
 */
export function periodosHastaHoy(
  { desde, hasta, frecuencia }: VigenciaDeGasto,
  hoy: string,
): readonly string[] {
  const tope = Math.min(
    mesesCorridos(hoy),
    hasta === null ? Number.POSITIVE_INFINITY : mesesCorridos(hasta),
  );
  const paso = cadaMeses(frecuencia);
  const periodos: string[] = [];
  for (let mes = mesesCorridos(desde); mes <= tope; mes += paso) {
    periodos.push(deMesesCorridos(mes));
  }
  return periodos;
}

/**
 * El próximo vencimiento a partir de `hoy` (inclusive): el primero de la
 * grilla de períodos del gasto que no pasó, o `null` si ya terminó.
 */
export function proximoVencimiento(
  gasto: VigenciaDeGasto & { readonly diaDeVencimiento: number },
  hoy: string,
): string | null {
  const paso = cadaMeses(gasto.frecuencia);
  const inicio = mesesCorridos(gasto.desde);
  const actual = mesesCorridos(hoy);
  // El primer período de la grilla que no queda antes del mes de hoy.
  const saltos = actual <= inicio ? 0 : Math.floor((actual - inicio) / paso);
  for (let k = saltos; k <= saltos + 1; k += 1) {
    const periodo = deMesesCorridos(inicio + k * paso);
    const vence = vencimientoDelPeriodo(periodo, gasto.diaDeVencimiento);
    if (vence < hoy) {
      continue;
    }
    return gasto.hasta !== null && periodo > gasto.hasta.slice(0, 7)
      ? null
      : vence;
  }
  return null;
}
