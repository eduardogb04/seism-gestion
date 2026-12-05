/**
 * Subidas en dos pasos (O4, DISENO_CONECTOR_MCP §4): una IA no puede mandar
 * 100 MB dentro de un mensaje, así que pide un enlace de un solo uso, sube el
 * archivo ahí y después una operación lo toma con `tomarSubida`.
 *
 * Los bytes esperan en el almacén bajo `subidas/<id>` (clave propia, nunca el
 * nombre que manda la persona). En la base queda solo el hash del token.
 */

import {
  type ArchivoSubido,
  TOPE_DE_DOCUMENTO,
  validarArchivo,
} from "../casos-uso/documentos/documentos.ts";
import { catalogo } from "../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../dominio/compartido/errores/error-sistema.ts";
import { armado } from "../infraestructura/arranque/armado.ts";
import { referenciaDesde } from "../puertos/almacen-documentos.ts";
import type { Llamador } from "./operaciones/operacion.ts";
import { limpiarSubidasVencidas } from "./subidas-limpieza.ts";
import {
  evaluarRecepcion,
  hashDeToken,
  leerConTope,
  MINUTOS_DE_VIDA,
  nuevoToken,
} from "./subidas-nucleo.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MINUTO = 60_000;

function urlPublica(): string {
  return (process.env.APP_URL_PUBLICA ?? "http://localhost:3000").replace(
    /\/+$/,
    "",
  );
}

export async function pedirSubida(
  llamador: Llamador,
  nombre: string,
  tamano: number,
): Promise<{
  subidaId: string;
  url: string;
  urlParaPersonas: string;
  expiraEn: string;
}> {
  const { prisma, almacen } = armado();
  const ahora = new Date();
  await limpiarSubidasVencidas(prisma, almacen, ahora);
  const token = nuevoToken();
  const fila = await prisma.subida.create({
    data: {
      usuarioId: String(llamador.actor.usuarioId),
      tokenHash: hashDeToken(token),
      nombre,
      tamanoDeclarado: tamano,
      expiraEn: new Date(ahora.getTime() + MINUTOS_DE_VIDA * MINUTO),
      creadoEn: ahora,
    },
  });
  const base = urlPublica();
  return {
    subidaId: fila.id,
    url: `${base}/api/subidas/${fila.id}?t=${token}`,
    urlParaPersonas: `${base}/subir/${fila.id}?t=${token}`,
    expiraEn: fila.expiraEn.toISOString(),
  };
}

/** Solo de las propias: una ajena o inexistente da el mismo error. */
export async function estadoDeSubida(llamador: Llamador, subidaId: string) {
  const fila = UUID.test(subidaId)
    ? await armado().prisma.subida.findUnique({ where: { id: subidaId } })
    : null;
  if (fila === null || fila.usuarioId !== String(llamador.actor.usuarioId)) {
    throw nuevoError(catalogo.DOM_0009, { entidad: "subida" });
  }
  const vencida =
    fila.estado === "pendiente" && fila.expiraEn.getTime() <= Date.now();
  return {
    estado: vencida ? ("vencida" as const) : fila.estado,
    nombre: fila.nombre,
    tamano: fila.tamano ?? fila.tamanoDeclarado,
  };
}

export type ResultadoDeRecepcion =
  | { readonly ok: true; readonly tamano: number }
  | {
      readonly ok: false;
      readonly estado: 400 | 403 | 404 | 409 | 410 | 413;
      readonly mensaje: string;
    };

const falla = (
  estado: 400 | 403 | 404 | 409 | 410 | 413,
  mensaje: string,
): ResultadoDeRecepcion => ({ ok: false, estado, mensaje });

/** El `PUT`: valida token, estado, vencimiento y tamaño; lee con tope; guarda. */
export async function recibirSubida(
  subidaId: string,
  token: string | null,
  contentLength: number | null,
  cuerpo: ReadableStream<Uint8Array> | null,
): Promise<ResultadoDeRecepcion> {
  const { prisma, almacen } = armado();
  const fila = UUID.test(subidaId)
    ? await prisma.subida.findUnique({ where: { id: subidaId } })
    : null;
  if (fila === null) {
    return falla(404, "No existe esa subida.");
  }
  const ahora = new Date();
  const veredicto = evaluarRecepcion(fila, token, ahora, contentLength);
  if (!veredicto.ok) {
    return veredicto;
  }
  // Se reserva antes de leer: dos PUT a la vez no pueden pisarse el archivo.
  const reservada = await prisma.subida.updateMany({
    where: { id: fila.id, estado: "pendiente" },
    data: { estado: "recibida", recibidaEn: ahora },
  });
  if (reservada.count === 0) {
    return falla(409, "Este enlace ya se usó: pedí uno nuevo.");
  }
  const devolver = (r: ResultadoDeRecepcion) =>
    prisma.subida
      .update({
        where: { id: fila.id },
        data: { estado: "pendiente", recibidaEn: null },
      })
      .then(() => r);
  const bytes = await leerConTope(cuerpo, TOPE_DE_DOCUMENTO).catch(() => null);
  if (bytes === null) {
    return devolver(falla(413, "El archivo pesa más de 100 MB."));
  }
  if (bytes.length !== fila.tamanoDeclarado) {
    return devolver(
      falla(
        400,
        "El tamaño no coincide con el que se declaró al pedir la subida.",
      ),
    );
  }
  const validado = validarArchivo({ nombre: fila.nombre, bytes });
  if (!validado.ok) {
    return devolver(falla(400, validado.mensaje));
  }
  const referencia = await almacen.guardar(
    referenciaDesde(`subidas/${fila.id}`),
    bytes,
    validado.archivo.tipoMime,
  );
  await prisma.subida.update({
    where: { id: fila.id },
    data: { referencia, tamano: bytes.length },
  });
  return { ok: true, tamano: bytes.length };
}

/** Para `/subir/<id>`: la subida si es de esa persona; `null` si no. */
export async function subidaPropia(usuarioId: string, subidaId: string) {
  if (!UUID.test(subidaId)) {
    return null;
  }
  const fila = await armado().prisma.subida.findUnique({
    where: { id: subidaId },
  });
  return fila === null || fila.usuarioId !== usuarioId ? null : fila;
}

/**
 * Lo que usa el MCP (O8) antes de ejecutar: exige que la subida sea del llamador
 * y esté recibida, y devuelve el archivo SIN marcarla. Así, si la operación
 * falla, el archivo sigue esperando hasta que venza. Ajena e inexistente dan el
 * mismo error (no revela si existe).
 */
export async function leerSubida(
  llamador: Llamador,
  subidaId: string,
): Promise<ArchivoSubido> {
  const { almacen } = armado();
  const fila = await subidaPropia(String(llamador.actor.usuarioId), subidaId);
  if (fila === null) {
    throw nuevoError(catalogo.DOM_0009, { entidad: "subida" });
  }
  if (fila.estado !== "recibida" || fila.referencia === null) {
    throw nuevoError(catalogo.DOM_0001, {
      entidad: "subida",
      estado: fila.estado,
    });
  }
  const bytes = await almacen.leer(referenciaDesde(fila.referencia));
  return { nombre: fila.nombre, bytes };
}

/** Después de una operación exitosa: la marca usada y borra los bytes del almacén temporal. */
export async function marcarSubidaUsada(subidaId: string): Promise<void> {
  const { prisma, almacen } = armado();
  const fila = await prisma.subida.findUnique({ where: { id: subidaId } });
  if (fila === null) {
    return;
  }
  const tomada = await prisma.subida.updateMany({
    where: { id: fila.id, estado: "recibida" },
    data: { estado: "usada", usadaEn: new Date() },
  });
  if (tomada.count > 0 && fila.referencia !== null) {
    await almacen.retirar(referenciaDesde(fila.referencia));
  }
}

/** Leer y marcar de una vez, para quien no necesite esperar el resultado de la operación. */
export async function tomarSubida(
  llamador: Llamador,
  subidaId: string,
): Promise<ArchivoSubido> {
  const archivo = await leerSubida(llamador, subidaId);
  await marcarSubidaUsada(subidaId);
  return archivo;
}
