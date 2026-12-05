/**
 * El enlace de suscripción iCal por usuario (O6): un `.ics` secreto que se
 * pega una vez en Google Calendar, Outlook o el celular y muestra ahí lo mismo
 * que la persona ve en `/calendario`. No guarda eventos: cada lectura arma el
 * feed desde la agenda, con el rol que la persona tiene en ese momento.
 *
 * En la base solo queda el hash del token; hay una suscripción activa por
 * persona (generar otra revoca la anterior).
 */

import {
  claveDeEntrada,
  enlaceDelCalendario,
} from "../app/calendario/eventos.ts";
import {
  type EntradaDelCalendario,
  ETIQUETAS_DE_TIPO,
  TIPOS_DE_ENTRADA,
} from "../casos-uso/calendario/calendario.ts";
import {
  type EventoDeFeed,
  feedIcs,
} from "../dominio/calendario/recordatorios.ts";
import { armado } from "../infraestructura/arranque/armado.ts";
import { urlPublica } from "./mcp/url-publica.ts";
import { hashDeToken, nuevoToken } from "./subidas-nucleo.ts";

/** Meses del feed: el anterior, el actual y los 11 siguientes. */
const MESES_ATRAS = 1;
const MESES_ADELANTE = 11;
const UTC_ARGENTINA = -3 * 3_600_000;

export const RUTA_DEL_FEED = "/calendario/suscripcion";

/** Los `aaaa-mm` del feed a partir de `ahora` (el mes se cuenta en hora de Argentina). */
export function mesesDelFeed(ahora: Date): string[] {
  const local = new Date(ahora.getTime() + UTC_ARGENTINA);
  const meses: string[] = [];
  for (let i = -MESES_ATRAS; i <= MESES_ADELANTE; i++) {
    const m = new Date(
      Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + i, 1),
    );
    meses.push(
      `${m.getUTCFullYear()}-${String(m.getUTCMonth() + 1).padStart(2, "0")}`,
    );
  }
  return meses;
}

/** Una entrada de la agenda como evento: sin importes, solo el tipo, el título (comprobante y cliente) y su enlace. */
export function eventoDeEntrada(
  entrada: EntradaDelCalendario,
  base: string,
): EventoDeFeed {
  const clave = claveDeEntrada(entrada);
  const hora = entrada.recordatorio?.hora ?? null;
  const titulo =
    hora !== null && entrada.titulo.startsWith(`${hora} · `)
      ? entrada.titulo.slice(hora.length + 3)
      : entrada.titulo;
  const url = `${base}${enlaceDelCalendario(
    { mes: entrada.fecha.slice(0, 7), vista: null, tipos: TIPOS_DE_ENTRADA },
    { evento: clave },
  )}`;
  return {
    uid: clave,
    fecha: entrada.fecha,
    hora,
    titulo,
    descripcion: [
      ETIQUETAS_DE_TIPO[entrada.tipo],
      ...(entrada.vencida ? ["Vencida"] : []),
      `Ver en el sistema: ${url}`,
    ].join("\n"),
    url,
  };
}

export function sinEntradasDuplicadas(
  eventos: readonly EventoDeFeed[],
): EventoDeFeed[] {
  return [...new Map(eventos.map((e) => [e.uid, e])).values()];
}

/** Crea una suscripción nueva (revoca la activa) y devuelve la dirección: la única vez que se ve el token. */
export async function generarEnlace(
  usuarioId: string,
): Promise<{ url: string }> {
  const { prisma } = armado();
  const ahora = new Date();
  const token = nuevoToken();
  await prisma.$transaction([
    prisma.calendarioSuscripcion.updateMany({
      where: { usuarioId, revocadoEn: null },
      data: { revocadoEn: ahora },
    }),
    prisma.calendarioSuscripcion.create({
      data: { usuarioId, tokenHash: hashDeToken(token), creadoEn: ahora },
    }),
  ]);
  return { url: `${urlPublica()}${RUTA_DEL_FEED}/${token}` };
}

export async function cortarEnlace(usuarioId: string): Promise<void> {
  await armado().prisma.calendarioSuscripcion.updateMany({
    where: { usuarioId, revocadoEn: null },
    data: { revocadoEn: new Date() },
  });
}

export async function estadoDeSuscripcion(usuarioId: string): Promise<{
  activa: boolean;
  creadaEn: string | null;
  ultimoUso: string | null;
}> {
  const fila = await armado().prisma.calendarioSuscripcion.findFirst({
    where: { usuarioId, revocadoEn: null },
  });
  return {
    activa: fila !== null,
    creadaEn: fila?.creadoEn.toISOString() ?? null,
    ultimoUso: fila?.ultimoUso?.toISOString() ?? null,
  };
}

/**
 * El `.ics` del dueño del token, o `null` si el token no existe, está
 * revocado o la persona está revocada o dada de baja (el pedido responde 404
 * sin decir por qué).
 */
export async function feedDeToken(
  token: string,
  request?: Request,
): Promise<string | null> {
  const { prisma, calendario } = armado();
  const ahora = new Date();
  const fila = await prisma.calendarioSuscripcion.findUnique({
    where: { tokenHash: hashDeToken(token) },
    include: { usuario: true },
  });
  if (
    fila === null ||
    fila.revocadoEn !== null ||
    fila.usuario.estado !== "activo" ||
    fila.usuario.eliminadoEn !== null
  ) {
    return null;
  }
  const quien = { id: fila.usuarioId, rol: fila.usuario.rol };
  const base = urlPublica(request);
  // De a uno: cada mes abre su transacción y trece a la vez agotan el pozo de conexiones.
  const porMes = [];
  for (const mes of mesesDelFeed(ahora)) {
    porMes.push(await calendario.mes({ mes }, quien));
  }
  await prisma.calendarioSuscripcion.update({
    where: { id: fila.id },
    data: { ultimoUso: ahora },
  });
  const eventos = sinEntradasDuplicadas(
    porMes.flatMap((c) => c.entradas.map((e) => eventoDeEntrada(e, base))),
  );
  return feedIcs(
    "SeisM",
    eventos,
    ahora.toISOString().replace(/[-:]|\.\d{3}/g, ""),
  );
}
