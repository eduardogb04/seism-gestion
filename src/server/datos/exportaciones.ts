/**
 * Exportaciones grandes para las IAs (O7, DISENO_CONECTOR_MCP §4 ter): el
 * archivo CSV se guarda en el almacén (`exportaciones/<id>`) y la persona o su
 * IA lo baja con un enlace de UN SOLO USO que dura 15 minutos. En la base queda
 * solo el hash del token. Después de servirlo, el archivo se borra del almacén.
 * Cada exportación queda en la auditoría (quién, qué y cuántas filas).
 */

import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import { referenciaDesde } from "../../puertos/almacen-documentos.ts";
import type { Llamador } from "../operaciones/operacion.ts";
import { hashDeToken, nuevoToken, tokenCoincide } from "../subidas-nucleo.ts";

export const MINUTOS_DE_VIDA_DE_EXPORTACION = 15;
const MINUTO = 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function urlPublica(): string {
  return (process.env.APP_URL_PUBLICA ?? "http://localhost:3000").replace(
    /\/+$/,
    "",
  );
}

/** Borra del almacén y marca vencidas las que nadie bajó a tiempo. */
async function limpiarVencidas(ahora: Date): Promise<void> {
  const { prisma, almacen } = armado();
  const viejas = await prisma.exportacion.findMany({
    where: { estado: "lista", expiraEn: { lt: ahora } },
    select: { id: true, referencia: true },
  });
  for (const vieja of viejas) {
    if (vieja.referencia !== null) {
      await almacen.retirar(referenciaDesde(vieja.referencia));
    }
    await prisma.exportacion.update({
      where: { id: vieja.id },
      data: { estado: "vencida", referencia: null },
    });
  }
}

export type ExportacionCreada = {
  readonly url: string;
  readonly expiraEn: string;
  readonly filas: number;
};

/** Guarda el archivo, deja el enlace de un solo uso y lo anota en la auditoría. */
export async function guardarExportacion(
  llamador: Llamador,
  archivo: {
    readonly bytes: Uint8Array;
    readonly formato: "csv";
    readonly filas: number;
    /** Qué se exportó: `consulta:facturas` o `resumen:facturado`, para la auditoría. */
    readonly que: string;
  },
): Promise<ExportacionCreada> {
  const { prisma, almacen } = armado();
  const ahora = new Date();
  await limpiarVencidas(ahora);
  const token = nuevoToken();
  const usuarioId = String(llamador.actor.usuarioId);
  const fila = await prisma.exportacion.create({
    data: {
      usuarioId,
      tokenHash: hashDeToken(token),
      formato: archivo.formato,
      filas: archivo.filas,
      expiraEn: new Date(
        ahora.getTime() + MINUTOS_DE_VIDA_DE_EXPORTACION * MINUTO,
      ),
      creadoEn: ahora,
    },
  });
  try {
    const referencia = await almacen.guardar(
      referenciaDesde(`exportaciones/${fila.id}`),
      archivo.bytes,
      "text/csv",
    );
    await prisma.exportacion.update({
      where: { id: fila.id },
      data: { referencia },
    });
  } catch (error) {
    await prisma.exportacion.update({
      where: { id: fila.id },
      data: { estado: "vencida" },
    });
    throw error;
  }
  await prisma.auditoria.create({
    data: {
      entidad: "Exportacion",
      entidadId: fila.id,
      accion: "crear",
      despues: {
        que: archivo.que,
        filas: archivo.filas,
        formato: archivo.formato,
      },
      actor: { tipo: "persona", usuarioId },
      en: ahora,
    },
  });
  return {
    url: `${urlPublica()}/api/exportaciones/${fila.id}?t=${token}`,
    expiraEn: fila.expiraEn.toISOString(),
    filas: archivo.filas,
  };
}

export type ResultadoDeDescarga =
  | { readonly ok: true; readonly bytes: Uint8Array; readonly nombre: string }
  | {
      readonly ok: false;
      readonly estado: 403 | 404 | 409 | 410;
      readonly mensaje: string;
    };

/** El `GET` del enlace: token, estado y vencimiento; se marca descargada antes de leer (un solo uso). */
export async function descargarExportacion(
  id: string,
  token: string | null,
): Promise<ResultadoDeDescarga> {
  const { prisma, almacen } = armado();
  const fila = UUID.test(id)
    ? await prisma.exportacion.findUnique({ where: { id } })
    : null;
  if (fila === null) {
    return { ok: false, estado: 404, mensaje: "No existe esa exportación." };
  }
  if (token === null || !tokenCoincide(token, fila.tokenHash)) {
    return { ok: false, estado: 403, mensaje: "El enlace no es válido." };
  }
  if (fila.estado === "descargada") {
    return {
      ok: false,
      estado: 409,
      mensaje: "Este enlace ya se usó: pedí otra exportación.",
    };
  }
  const ahora = new Date();
  if (
    fila.estado !== "lista" ||
    fila.expiraEn.getTime() <= ahora.getTime() ||
    fila.referencia === null
  ) {
    return {
      ok: false,
      estado: 410,
      mensaje: "El enlace venció: pedí otra exportación.",
    };
  }
  const tomada = await prisma.exportacion.updateMany({
    where: { id: fila.id, estado: "lista" },
    data: { estado: "descargada", descargadaEn: ahora },
  });
  if (tomada.count === 0) {
    return {
      ok: false,
      estado: 409,
      mensaje: "Este enlace ya se usó: pedí otra exportación.",
    };
  }
  const referencia = referenciaDesde(fila.referencia);
  let bytes: Uint8Array;
  try {
    bytes = await almacen.leer(referencia);
  } catch {
    throw nuevoError(catalogo.INF_0001, {
      motivo: "falta el archivo de una exportación",
    });
  }
  await almacen.retirar(referencia);
  await prisma.exportacion.update({
    where: { id: fila.id },
    data: { referencia: null },
  });
  return {
    ok: true,
    bytes,
    nombre: `exportacion-${fila.creadoEn.toISOString().slice(0, 10)}.${fila.formato}`,
  };
}
