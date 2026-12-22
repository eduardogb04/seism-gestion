/**
 * El día de hoy en la zona del negocio y los días que faltan para una fecha.
 * Lo usan las pantallas y `src/server`; un caso de uso con reloj inyectado usa
 * ese reloj.
 */

export const ZONA_DEL_NEGOCIO = "America/Argentina/Buenos_Aires";

const DIA = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONA_DEL_NEGOCIO,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** `aaaa-mm-dd` de un instante (por defecto, ahora) en la zona del negocio. */
export function hoyISO(instante: Date = new Date()): string {
  return DIA.format(instante);
}

/** Días entre hoy y una fecha `aaaa-mm-dd` (negativo si ya pasó). */
export function diasHasta(fecha: string): number {
  const hoy = Date.parse(`${hoyISO()}T00:00:00Z`);
  return Math.round(
    (Date.parse(`${fecha.slice(0, 10)}T00:00:00Z`) - hoy) / 86_400_000,
  );
}
