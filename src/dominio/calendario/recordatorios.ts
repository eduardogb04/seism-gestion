/**
 * Los recordatorios y reuniones propios del calendario (R15): cuándo ocurren
 * los que se repiten y cómo salen hacia afuera (el enlace de Google Calendar y
 * el archivo `.ics`). Todo en fecha civil argentina: un día `aaaa-mm-dd` y una
 * hora `HH:MM`, sin zona; la zona (`America/Argentina/Buenos_Aires`, sin
 * horario de verano) la nombran solo los formatos de salida.
 */

import { catalogo } from "../compartido/errores/catalogo.ts";
import { nuevoError } from "../compartido/errores/error-sistema.ts";
import {
  diferenciaEnDias,
  type FechaHora,
  formatearISO,
  parsearISO,
  sumarDias,
  sumarMeses,
} from "../compartido/reloj.ts";

export const TIPOS_DE_RECORDATORIO = [
  "reunion",
  "recordatorio",
  "llamada",
  "otro",
] as const;

export type TipoDeRecordatorio = (typeof TIPOS_DE_RECORDATORIO)[number];

export const ETIQUETAS_DE_RECORDATORIO: Readonly<
  Record<TipoDeRecordatorio, string>
> = {
  reunion: "Reunión",
  recordatorio: "Recordatorio",
  llamada: "Llamada",
  otro: "Otro",
};

export const REPETICIONES = ["no", "semanal", "mensual"] as const;

export type Repeticion = (typeof REPETICIONES)[number];

/** Lo que dura un recordatorio con hora si no se dijo cuánto: la reunión lo trae en el formulario, el resto lo asume al exportar. */
export const DURACION_POR_DEFECTO = 60;

/** La zona de los formatos de salida. */
export const ZONA_DE_SALIDA = "America/Argentina/Buenos_Aires";

/** Lo que hace falta para saber cuándo ocurre. */
export type CronogramaDeRecordatorio = {
  /** `aaaa-mm-dd`: la primera (o única) ocurrencia. */
  readonly fecha: string;
  readonly repeticion: string;
  /** `aaaa-mm-dd` o `null`: la última fecha en que todavía ocurre. */
  readonly repetirHasta: string | null;
};

/** Lo que hace falta para exportarlo. */
export type RecordatorioParaExportar = CronogramaDeRecordatorio & {
  readonly id: string;
  readonly titulo: string;
  readonly hora: string | null;
  readonly duracionMinutos: number | null;
  readonly lugar: string | null;
  readonly descripcion: string | null;
};

function dia(texto: string): FechaHora {
  const leido = parsearISO(`${texto}T00:00:00.000`);
  if (!leido.ok) {
    throw nuevoError(catalogo.INF_0001, { motivo: "día inválido", texto });
  }
  return leido.fechaHora;
}

const aTexto = (fecha: FechaHora): string => formatearISO(fecha).slice(0, 10);

/** Un tope contra un rango que se pidió sin límite: ninguna repetición razonable lo pasa. */
const TOPE_DE_OCURRENCIAS = 2000;

/**
 * Los días (`aaaa-mm-dd`) en que ocurre dentro de `[desde, hasta)`, de menor a
 * mayor. Sin repetición es su fecha, si cae en el rango. Semanal: cada 7 días
 * desde la fecha. Mensual: el mismo día de cada mes; si el mes no lo tiene
 * (el 31 en abril) cae el último. `repetirHasta` es el último día que cuenta.
 */
export function ocurrenciasEnRango(
  { fecha, repeticion, repetirHasta }: CronogramaDeRecordatorio,
  desde: string,
  hasta: string,
): readonly string[] {
  if (repeticion !== "semanal" && repeticion !== "mensual") {
    return fecha >= desde && fecha < hasta ? [fecha] : [];
  }
  const despuesDelUltimo =
    repetirHasta === null ? null : aTexto(sumarDias(dia(repetirHasta), 1));
  const limite =
    despuesDelUltimo !== null && despuesDelUltimo < hasta
      ? despuesDelUltimo
      : hasta;
  const base = dia(fecha);
  const ocurrencias: string[] = [];
  const arranque = desde > fecha ? dia(desde) : base;
  let k = 0;
  if (repeticion === "semanal") {
    k = Math.max(0, Math.floor(diferenciaEnDias(arranque, base) / 7));
  } else {
    k = Math.max(
      0,
      (arranque.anio - base.anio) * 12 + (arranque.mes - base.mes) - 1,
    );
  }
  for (let vueltas = 0; vueltas < TOPE_DE_OCURRENCIAS; vueltas += 1, k += 1) {
    const ocurre = aTexto(
      repeticion === "semanal" ? sumarDias(base, 7 * k) : sumarMeses(base, k),
    );
    if (ocurre >= limite) {
      break;
    }
    if (ocurre >= desde) {
      ocurrencias.push(ocurre);
    }
  }
  return ocurrencias;
}

/** `aaaa-mm-ddTHH:MM` de fin: el comienzo más la duración (o la de por defecto). */
function finDe(
  fecha: string,
  hora: string,
  duracionMinutos: number | null,
): { readonly fecha: string; readonly hora: string } {
  const [h = 0, m = 0] = hora.split(":").map(Number);
  const total = h * 60 + m + (duracionMinutos ?? DURACION_POR_DEFECTO);
  const dias = Math.floor(total / 1440);
  const resto = total - dias * 1440;
  return {
    fecha: aTexto(sumarDias(dia(fecha), dias)),
    hora: `${String(Math.floor(resto / 60)).padStart(2, "0")}:${String(resto % 60).padStart(2, "0")}`,
  };
}

const sinGuiones = (texto: string): string => texto.replaceAll("-", "");
const sinPuntos = (hora: string): string => `${hora.replace(":", "")}00`;

/** La regla de repetición en formato iCalendar, sin el prefijo `RRULE:`; `null` si no se repite. */
function reglaDeRepeticion(r: RecordatorioParaExportar): string | null {
  if (r.repeticion !== "semanal" && r.repeticion !== "mensual") {
    return null;
  }
  const partes = [`FREQ=${r.repeticion === "semanal" ? "WEEKLY" : "MONTHLY"}`];
  if (r.repeticion === "mensual" && r.fecha.endsWith("-31")) {
    // El 31 cae el último día de los meses que no lo tienen.
    partes.push("BYMONTHDAY=28,29,30,31", "BYSETPOS=-1");
  }
  if (r.repetirHasta !== null) {
    // 23:59:59 de Argentina (UTC-3) del último día: ya en UTC es del día siguiente.
    partes.push(
      `UNTIL=${sinGuiones(aTexto(sumarDias(dia(r.repetirHasta), 1)))}T025959Z`,
    );
  }
  return partes.join(";");
}

/** El enlace que abre «Agregar a Google Calendar» con el evento ya completo. */
export function enlaceDeGoogleCalendar(r: RecordatorioParaExportar): string {
  const consulta = new URLSearchParams({ action: "TEMPLATE", text: r.titulo });
  if (r.hora === null) {
    consulta.set(
      "dates",
      `${sinGuiones(r.fecha)}/${sinGuiones(aTexto(sumarDias(dia(r.fecha), 1)))}`,
    );
  } else {
    const fin = finDe(r.fecha, r.hora, r.duracionMinutos);
    consulta.set(
      "dates",
      `${sinGuiones(r.fecha)}T${sinPuntos(r.hora)}/${sinGuiones(fin.fecha)}T${sinPuntos(fin.hora)}`,
    );
    consulta.set("ctz", ZONA_DE_SALIDA);
  }
  if (r.descripcion !== null) {
    consulta.set("details", r.descripcion);
  }
  if (r.lugar !== null) {
    consulta.set("location", r.lugar);
  }
  const regla = reglaDeRepeticion(r);
  if (regla !== null) {
    consulta.set("recur", `RRULE:${regla}`);
  }
  return `https://calendar.google.com/calendar/render?${consulta}`;
}

const SALTO = "\r\n";

function escapar(texto: string): string {
  return texto
    .replaceAll("\\", "\\\\")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,")
    .replaceAll("\r\n", "\\n")
    .replaceAll("\n", "\\n");
}

/** Una línea iCalendar plegada a 75 bytes por renglón, sin cortar un carácter. */
function plegar(linea: string): string {
  const codificador = new TextEncoder();
  const renglones: string[] = [];
  let actual = "";
  let bytes = 0;
  for (const caracter of linea) {
    const largo = codificador.encode(caracter).length;
    // Los renglones de continuación llevan un espacio delante: 74 bytes de texto.
    if (bytes + largo > (renglones.length === 0 ? 75 : 74)) {
      renglones.push(actual);
      actual = "";
      bytes = 0;
    }
    actual += caracter;
    bytes += largo;
  }
  renglones.push(actual);
  return renglones.join(`${SALTO} `);
}

const CABECERA_ICS = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//SeisM//Gestion//ES",
  "CALSCALE:GREGORIAN",
  "BEGIN:VTIMEZONE",
  `TZID:${ZONA_DE_SALIDA}`,
  "BEGIN:STANDARD",
  "TZOFFSETFROM:-0300",
  "TZOFFSETTO:-0300",
  "TZNAME:-03",
  "DTSTART:19700101T000000",
  "END:STANDARD",
  "END:VTIMEZONE",
];

/** Las líneas `DTSTART` y `DTEND`: de todo el día si no hay hora. */
function lineasDeFecha(
  fecha: string,
  hora: string | null,
  duracionMinutos: number | null,
): string[] {
  if (hora === null) {
    return [
      `DTSTART;VALUE=DATE:${sinGuiones(fecha)}`,
      `DTEND;VALUE=DATE:${sinGuiones(aTexto(sumarDias(dia(fecha), 1)))}`,
    ];
  }
  const fin = finDe(fecha, hora, duracionMinutos);
  return [
    `DTSTART;TZID=${ZONA_DE_SALIDA}:${sinGuiones(fecha)}T${sinPuntos(hora)}`,
    `DTEND;TZID=${ZONA_DE_SALIDA}:${sinGuiones(fin.fecha)}T${sinPuntos(fin.hora)}`,
  ];
}

const comoArchivo = (lineas: readonly string[]): string =>
  `${lineas.map(plegar).join(SALTO)}${SALTO}`;

/**
 * El archivo `.ics` de un recordatorio: un solo VEVENT, con su regla si se
 * repite. `ahoraUtc` es `AAAAMMDDTHHMMSSZ`, para el sello de creación.
 */
export function archivoIcs(
  r: RecordatorioParaExportar,
  ahoraUtc: string,
): string {
  const lineas = [
    ...CABECERA_ICS,
    "BEGIN:VEVENT",
    `UID:${r.id}@seism-gestion`,
    `DTSTAMP:${ahoraUtc}`,
    ...lineasDeFecha(r.fecha, r.hora, r.duracionMinutos),
  ];
  const regla = reglaDeRepeticion(r);
  if (regla !== null) {
    lineas.push(`RRULE:${regla}`);
  }
  lineas.push(`SUMMARY:${escapar(r.titulo)}`);
  if (r.lugar !== null) {
    lineas.push(`LOCATION:${escapar(r.lugar)}`);
  }
  if (r.descripcion !== null) {
    lineas.push(`DESCRIPTION:${escapar(r.descripcion)}`);
  }
  lineas.push("END:VEVENT", "END:VCALENDAR");
  return comoArchivo(lineas);
}

/** Una entrada del feed de suscripción: ya ocurrió en su fecha, sin regla de repetición. */
export type EventoDeFeed = {
  /** Estable entre lecturas: el calendario lo usa para no duplicar. */
  readonly uid: string;
  readonly fecha: string;
  readonly hora: string | null;
  readonly titulo: string;
  readonly descripcion: string | null;
  /** La entrada en el sistema. */
  readonly url: string;
};

/** El `.ics` de suscripción: un VCALENDAR con un VEVENT por entrada. */
export function feedIcs(
  nombre: string,
  eventos: readonly EventoDeFeed[],
  ahoraUtc: string,
): string {
  const lineas = [
    ...CABECERA_ICS,
    `X-WR-CALNAME:${escapar(nombre)}`,
    `X-WR-TIMEZONE:${ZONA_DE_SALIDA}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];
  for (const e of eventos) {
    lineas.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}@seism-gestion`,
      `DTSTAMP:${ahoraUtc}`,
      ...lineasDeFecha(e.fecha, e.hora, null),
      `SUMMARY:${escapar(e.titulo)}`,
    );
    if (e.descripcion !== null) {
      lineas.push(`DESCRIPTION:${escapar(e.descripcion)}`);
    }
    lineas.push(`URL:${e.url}`, "END:VEVENT");
  }
  lineas.push("END:VCALENDAR");
  return comoArchivo(lineas);
}
