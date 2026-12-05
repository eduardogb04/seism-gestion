/**
 * Reportar un problema (R16): lo que cualquier persona con sesión cuenta desde
 * cualquier pantalla. Crear y ver los propios, todos pueden; ver la lista
 * completa, pasar de estado y responder, solo administradores (lo exige la
 * acción o la página antes de llegar acá). No genera avisos: se revisa
 * entrando al panel.
 */

import { randomUUID } from "node:crypto";
import type { Prisma } from "../adaptadores/prisma/generado/client.ts";
import {
  type ArchivoSubido,
  validarArchivo,
} from "../casos-uso/documentos/documentos.ts";
import type { Actor } from "../dominio/compartido/actor.ts";
import {
  type ContextoDelReporte,
  type EstadoDeReporte,
  esEstado,
  esTipo,
  esUrgencia,
  inicioDeLaHora,
  LARGO_MAXIMO_DE_LA_RESPUESTA,
  LARGO_MAXIMO_DEL_TEXTO,
  LIMITE_POR_HORA,
  limpiarContexto,
  limpiarRuta,
  type TipoDeReporte,
  type Urgencia,
} from "../dominio/reportes/reportes.ts";
import { nuevaClaveDocumento } from "../infraestructura/arranque/almacen.ts";
import { armado } from "../infraestructura/arranque/armado.ts";

/** Algo que se le dice a la persona: no se pudo, y por qué. */
export class ErrorDeReportes extends Error {}

function jsonDe(actor: Actor): Prisma.InputJsonObject {
  return actor.tipo === "persona"
    ? {
        tipo: actor.tipo,
        usuarioId: actor.usuarioId,
        ...(actor.via === undefined ? {} : { via: actor.via }),
      }
    : { tipo: actor.tipo, proceso: actor.proceso };
}

function usuarioDe(actor: Actor): string {
  if (actor.tipo !== "persona") {
    throw new ErrorDeReportes("Solo una persona puede reportar.");
  }
  return actor.usuarioId;
}

export type DatosDeReporte = {
  readonly tipo: string;
  readonly texto: string;
  readonly urgencia: string | null;
  readonly ruta: string;
  readonly tituloPantalla: string;
  readonly contexto: unknown;
  /** La captura (o la imagen pegada o subida); `null`: sin imagen. */
  readonly captura: ArchivoSubido | null;
};

export async function crearReporte(
  actor: Actor,
  datos: DatosDeReporte,
): Promise<string> {
  const usuarioId = usuarioDe(actor);
  const { prisma, almacen } = armado();
  const texto = datos.texto.trim();
  if (!esTipo(datos.tipo)) {
    throw new ErrorDeReportes("Elegí qué tipo de reporte es.");
  }
  if (texto === "") {
    throw new ErrorDeReportes("Contanos qué pasó.");
  }
  if (texto.length > LARGO_MAXIMO_DEL_TEXTO) {
    throw new ErrorDeReportes(
      `El texto no puede pasar de ${LARGO_MAXIMO_DEL_TEXTO} caracteres.`,
    );
  }
  const urgencia =
    datos.tipo === "problema" && datos.urgencia !== null
      ? datos.urgencia
      : null;
  if (urgencia !== null && !esUrgencia(urgencia)) {
    throw new ErrorDeReportes("La urgencia no es válida.");
  }
  const ahora = new Date();
  const enLaHora = await prisma.reporte.count({
    where: {
      usuarioId,
      creadoEn: { gte: new Date(inicioDeLaHora(ahora.getTime())) },
    },
  });
  if (enLaHora >= LIMITE_POR_HORA) {
    throw new ErrorDeReportes(
      `Ya mandaste ${LIMITE_POR_HORA} reportes en la última hora. Probá de nuevo más tarde.`,
    );
  }
  const archivo = datos.captura === null ? null : validarArchivo(datos.captura);
  if (archivo !== null && !archivo.ok) {
    throw new ErrorDeReportes(archivo.mensaje);
  }
  const contexto: ContextoDelReporte = {
    ...limpiarContexto(datos.contexto),
    version: process.env.APP_VERSION ?? "",
  };
  const quien = jsonDe(actor);
  let capturaId: string | null = null;
  if (archivo?.ok) {
    const { nombre, bytes, tipoMime } = archivo.archivo;
    const referencia = await almacen.guardar(
      nuevaClaveDocumento(),
      bytes,
      tipoMime,
    );
    capturaId = randomUUID();
    await prisma.documento.create({
      data: {
        id: capturaId,
        referencia,
        nombre,
        tipoMime,
        tamano: bytes.length,
        creadoEn: ahora,
        creadoPor: quien,
        actualizadoEn: ahora,
        actualizadoPor: quien,
      },
    });
  }
  const id = randomUUID();
  const ruta = limpiarRuta(datos.ruta);
  await prisma.$transaction(async (tx) => {
    await tx.reporte.create({
      data: {
        id,
        tipo: datos.tipo,
        texto,
        urgencia,
        ruta,
        tituloPantalla: datos.tituloPantalla.slice(0, 200),
        contexto: contexto as unknown as Prisma.InputJsonObject,
        capturaId,
        estado: "nuevo",
        estadoEn: ahora,
        usuarioId,
        creadoEn: ahora,
        creadoPor: quien,
        actualizadoEn: ahora,
        actualizadoPor: quien,
      },
    });
    await tx.auditoria.create({
      data: {
        entidad: "Reporte",
        entidadId: id,
        accion: "crear",
        despues: { tipo: datos.tipo, urgencia, ruta },
        actor: quien,
        en: ahora,
      },
    });
  });
  return id;
}

export type ReporteLeido = {
  readonly id: string;
  readonly creadoEn: Date;
  readonly tipo: TipoDeReporte;
  readonly texto: string;
  readonly urgencia: Urgencia | null;
  readonly ruta: string;
  readonly tituloPantalla: string;
  readonly contexto: ContextoDelReporte;
  readonly capturaId: string | null;
  readonly estado: EstadoDeReporte;
  readonly respuesta: string | null;
  readonly estadoEn: Date;
  readonly persona: string;
};

type Fila = Prisma.ReporteGetPayload<{ include: { usuario: true } }>;

function leido(fila: Fila): ReporteLeido {
  return {
    id: fila.id,
    creadoEn: fila.creadoEn,
    tipo: esTipo(fila.tipo) ? fila.tipo : "problema",
    texto: fila.texto,
    urgencia:
      fila.urgencia !== null && esUrgencia(fila.urgencia)
        ? fila.urgencia
        : null,
    ruta: fila.ruta,
    tituloPantalla: fila.tituloPantalla,
    contexto: limpiarContexto(fila.contexto),
    capturaId: fila.capturaId,
    estado: esEstado(fila.estado) ? fila.estado : "nuevo",
    respuesta: fila.respuesta,
    estadoEn: fila.estadoEn,
    persona: fila.usuario.nombre ?? fila.usuario.email,
  };
}

/** Los reportes de una persona, los más nuevos primero. */
export async function listarMios(usuarioId: string): Promise<ReporteLeido[]> {
  const filas = await armado().prisma.reporte.findMany({
    where: { usuarioId, eliminadoEn: null },
    include: { usuario: true },
    orderBy: { creadoEn: "desc" },
    take: 200,
  });
  return filas.map(leido);
}

export type FiltroDeReportes = {
  readonly estados: readonly EstadoDeReporte[];
  readonly tipo: TipoDeReporte | null;
  readonly usuarioId: string | null;
};

/** La lista completa, filtrada (solo administradores: lo exige la página). */
export async function listarTodos(
  filtro: FiltroDeReportes,
): Promise<ReporteLeido[]> {
  const filas = await armado().prisma.reporte.findMany({
    where: {
      eliminadoEn: null,
      ...(filtro.estados.length > 0
        ? { estado: { in: [...filtro.estados] } }
        : {}),
      ...(filtro.tipo === null ? {} : { tipo: filtro.tipo }),
      ...(filtro.usuarioId === null ? {} : { usuarioId: filtro.usuarioId }),
    },
    include: { usuario: true },
    orderBy: { creadoEn: "desc" },
    take: 300,
  });
  return filas.map(leido);
}

/** Las personas que alguna vez reportaron, para el filtro. */
export async function personasQueReportaron(): Promise<
  { readonly id: string; readonly nombre: string }[]
> {
  const usuarios = await armado().prisma.usuario.findMany({
    where: { reportes: { some: { eliminadoEn: null } } },
    orderBy: { email: "asc" },
  });
  return usuarios.map(({ id, nombre, email }) => ({
    id,
    nombre: nombre ?? email,
  }));
}

/** Abre un reporte: si era «nuevo» pasa a «visto». */
export async function abrirReporte(
  actor: Actor,
  id: string,
): Promise<ReporteLeido | null> {
  const { prisma } = armado();
  const fila = await prisma.reporte.findFirst({
    where: { id, eliminadoEn: null },
    include: { usuario: true },
  });
  if (fila === null) {
    return null;
  }
  if (fila.estado !== "nuevo") {
    return leido(fila);
  }
  const ahora = new Date();
  const quien = jsonDe(actor);
  const actualizada = await prisma.$transaction(async (tx) => {
    const cambiada = await tx.reporte.update({
      where: { id },
      data: {
        estado: "visto",
        estadoEn: ahora,
        actualizadoEn: ahora,
        actualizadoPor: quien,
      },
      include: { usuario: true },
    });
    await tx.auditoria.create({
      data: {
        entidad: "Reporte",
        entidadId: id,
        accion: "actualizar",
        antes: { estado: "nuevo" },
        despues: { estado: "visto" },
        actor: quien,
        en: ahora,
      },
    });
    return cambiada;
  });
  return leido(actualizada);
}

/** Cambia el estado y la respuesta de un reporte. */
export async function responder(
  actor: Actor,
  id: string,
  estado: string,
  respuesta: string,
): Promise<void> {
  if (!esEstado(estado)) {
    throw new ErrorDeReportes("El estado no es válido.");
  }
  const texto = respuesta.trim();
  if (texto.length > LARGO_MAXIMO_DE_LA_RESPUESTA) {
    throw new ErrorDeReportes(
      `La respuesta no puede pasar de ${LARGO_MAXIMO_DE_LA_RESPUESTA} caracteres.`,
    );
  }
  const { prisma } = armado();
  const actual = await prisma.reporte.findFirst({
    where: { id, eliminadoEn: null },
  });
  if (actual === null) {
    throw new ErrorDeReportes("Ese reporte ya no existe.");
  }
  const ahora = new Date();
  const quien = jsonDe(actor);
  const nuevaRespuesta = texto === "" ? null : texto;
  await prisma.$transaction(async (tx) => {
    await tx.reporte.update({
      where: { id },
      data: {
        estado,
        respuesta: nuevaRespuesta,
        ...(actual.estado === estado ? {} : { estadoEn: ahora }),
        actualizadoEn: ahora,
        actualizadoPor: quien,
      },
    });
    await tx.auditoria.create({
      data: {
        entidad: "Reporte",
        entidadId: id,
        accion: "actualizar",
        antes: { estado: actual.estado, respuesta: actual.respuesta },
        despues: { estado, respuesta: nuevaRespuesta },
        actor: quien,
        en: ahora,
      },
    });
  });
}
