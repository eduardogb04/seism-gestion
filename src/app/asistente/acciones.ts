"use server";

/**
 * Las acciones del panel «Asistente» (A2). La persona sale solo de la sesión
 * (nunca de lo que manda el navegador); el asistente corre con sus permisos.
 * Confirmar y cancelar reciben solo el id de la propuesta: ninguna otra vía
 * ejecuta propuestas.
 */

import type {
  ResultadoDelAsistente,
  VistaDeMensaje,
} from "../../casos-uso/asistente/asistente.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import { asistente } from "../../server/asistente/armado.ts";
import { MAXIMO_IMAGENES } from "../../server/ia/leer-comprobante.ts";
import { conActorDeSesion } from "../(auth)/sesion-actual.ts";
import { sesionActual } from "../(auth)/sesion-de-cookie.ts";

const SIN_SESION = "Tu sesión venció: volvé a ingresar.";
const TOPE_BYTES = 10 * 1024 * 1024;
const ADJUNTOS_POR_HORA = 20;

type Quien = { readonly usuarioId: string; readonly rol: string };

/** Corre el trabajo con la persona de la sesión: el actor y el rol salen solo de ahí. */
async function conPersona<T>(
  trabajo: (quien: Quien) => Promise<T>,
  sinSesion: T,
): Promise<T> {
  const resultado = await conActorDeSesion(async (actor) => {
    const sesion = await sesionActual();
    if (actor.tipo !== "persona" || sesion === null) {
      return null;
    }
    return trabajo({ usuarioId: actor.usuarioId, rol: sesion.usuario.rol });
  });
  return resultado.ok && resultado.valor !== null ? resultado.valor : sinSesion;
}

const sinSesion: ResultadoDelAsistente = {
  ok: false,
  mensaje: SIN_SESION,
  conversacionId: null,
};

export async function enviarAlAsistente(
  conversacionId: string | null,
  texto: string,
  adjuntoId: string | null,
): Promise<ResultadoDelAsistente> {
  return conPersona(
    (quien) =>
      asistente().enviar(quien, {
        conversacionId:
          typeof conversacionId === "string" ? conversacionId : null,
        texto: typeof texto === "string" ? texto : "",
        adjuntoId: typeof adjuntoId === "string" ? adjuntoId : null,
      }),
    sinSesion,
  );
}

export async function confirmarPropuesta(
  propuestaId: string,
): Promise<ResultadoDelAsistente> {
  return conPersona(
    (quien) => asistente().confirmar(quien, String(propuestaId)),
    sinSesion,
  );
}

export async function cancelarPropuesta(
  propuestaId: string,
): Promise<ResultadoDelAsistente> {
  return conPersona(
    (quien) => asistente().cancelar(quien, String(propuestaId)),
    sinSesion,
  );
}

export async function cargarAsistente(): Promise<{
  readonly conversacionId: string | null;
  readonly mensajes: readonly VistaDeMensaje[];
}> {
  return conPersona((quien) => asistente().conversacion(quien, null), {
    conversacionId: null,
    mensajes: [],
  });
}

export type ResultadoDeAdjunto =
  | { readonly ok: true; readonly id: string; readonly nombre: string }
  | { readonly ok: false; readonly mensaje: string };

const esJpeg = (b: Uint8Array) =>
  b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

/**
 * El archivo que la persona adjunta en el chat: el original y las páginas que
 * preparó el navegador (JPEG). Se guarda para la persona; no se manda al
 * modelo hasta que ella pide registrar el egreso y confirma.
 */
export async function adjuntarAlAsistente(
  formulario: FormData,
): Promise<ResultadoDeAdjunto> {
  return conPersona((quien) => guardarAdjunto(quien, formulario), {
    ok: false,
    mensaje: SIN_SESION,
  });
}

async function guardarAdjunto(
  quien: Quien,
  formulario: FormData,
): Promise<ResultadoDeAdjunto> {
  const original = formulario.get("archivo");
  if (typeof original === "string" || original === null) {
    return { ok: false, mensaje: "No llegó el archivo." };
  }
  const bytes = new Uint8Array(await original.arrayBuffer());
  if (bytes.length === 0 || bytes.length > TOPE_BYTES) {
    return { ok: false, mensaje: "El archivo está vacío o pasa los 10 MB." };
  }
  const imagenes: string[] = [];
  for (const valor of formulario.getAll("imagen")) {
    if (typeof valor !== "string") {
      const b = new Uint8Array(await valor.arrayBuffer());
      if (b.length > TOPE_BYTES || !esJpeg(b)) {
        return {
          ok: false,
          mensaje: "No pude preparar el archivo para leerlo.",
        };
      }
      imagenes.push(Buffer.from(b).toString("base64"));
    }
  }
  if (imagenes.length === 0 || imagenes.length > MAXIMO_IMAGENES) {
    return { ok: false, mensaje: "No pude preparar el archivo para leerlo." };
  }
  const { prisma } = armado();
  const hace1h = new Date(Date.now() - 3600 * 1000);
  if (
    (await prisma.asistenteAdjunto.count({
      where: { usuarioId: quien.usuarioId, creadoEn: { gte: hace1h } },
    })) >= ADJUNTOS_POR_HORA
  ) {
    return {
      ok: false,
      mensaje: "Adjuntaste muchos archivos en poco tiempo. Probá en un rato.",
    };
  }
  // Los adjuntos viejos no se guardan: un día alcanza para pedir el egreso.
  await prisma.asistenteAdjunto.deleteMany({
    where: { creadoEn: { lt: new Date(Date.now() - 24 * 3600 * 1000) } },
  });
  const qr = formulario.get("qr");
  const nombre = [...original.name]
    .filter(
      (c) =>
        c.charCodeAt(0) > 31 &&
        c.charCodeAt(0) !== 127 &&
        c !== "<" &&
        c !== ">",
    )
    .join("")
    .slice(0, 80);
  const creado = await prisma.asistenteAdjunto.create({
    data: {
      usuarioId: quien.usuarioId,
      nombre: nombre === "" ? "archivo" : nombre,
      archivo: bytes,
      imagenes,
      textoQr: typeof qr === "string" && qr !== "" ? qr.slice(0, 2000) : null,
      creadoEn: new Date(),
    },
    select: { id: true, nombre: true },
  });
  return { ok: true, id: creado.id, nombre: creado.nombre };
}
