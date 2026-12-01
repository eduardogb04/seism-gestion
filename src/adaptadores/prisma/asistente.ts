/**
 * Repositorio del asistente (A2) con Prisma: conversaciones, propuestas y
 * adjuntos del chat. Todo se filtra por persona: una persona nunca lee ni
 * toca lo de otra.
 */
import type {
  AccionDeHacer,
  EstadoDePropuesta,
  FichaDePropuesta,
  Propuesta,
  RepositorioAsistente,
  RolDeMensaje,
} from "../../puertos/asistente.ts";
import type { ValorJson } from "../../puertos/ia.ts";
import { aFechaHora, aInstante } from "./conversiones.ts";
import type { Prisma, PrismaClient } from "./generado/client.ts";

function aPropuesta(fila: {
  id: string;
  usuarioId: string;
  conversacionId: string;
  accion: string;
  argumentos: Prisma.JsonValue;
  ficha: Prisma.JsonValue;
  estado: string;
  venceEn: Date;
  creadoEn: Date;
}): Propuesta {
  return {
    id: fila.id,
    usuarioId: fila.usuarioId,
    conversacionId: fila.conversacionId,
    accion: fila.accion as AccionDeHacer,
    argumentos: fila.argumentos as ValorJson,
    ficha: fila.ficha as unknown as FichaDePropuesta,
    estado: fila.estado as EstadoDePropuesta,
    venceEn: aFechaHora(fila.venceEn),
    creadoEn: aFechaHora(fila.creadoEn),
  };
}

export function crearRepositorioAsistente(
  prisma: PrismaClient,
): RepositorioAsistente {
  return {
    async agregarMensaje(m) {
      const fila = await prisma.asistenteMensaje.create({
        data: {
          usuarioId: m.usuarioId,
          conversacionId: m.conversacionId,
          rol: m.rol,
          contenido: m.contenido as Prisma.InputJsonValue,
          creadoEn: aInstante(m.en),
        },
        select: { id: true },
      });
      return fila.id;
    },

    async mensajesDe(usuarioId, conversacionId, cantidad) {
      const filas = await prisma.asistenteMensaje.findMany({
        where: { usuarioId, conversacionId },
        orderBy: [{ creadoEn: "desc" }, { id: "desc" }],
        take: cantidad,
      });
      return filas.reverse().map((f) => ({
        id: f.id,
        usuarioId: f.usuarioId,
        conversacionId: f.conversacionId,
        rol: f.rol as RolDeMensaje,
        contenido: f.contenido as ValorJson,
        creadoEn: aFechaHora(f.creadoEn),
      }));
    },

    async conversacionEsDe(usuarioId, conversacionId) {
      return (
        (await prisma.asistenteMensaje.count({
          where: { usuarioId, conversacionId },
        })) > 0
      );
    },

    async ultimaConversacion(usuarioId) {
      const ultima = await prisma.asistenteMensaje.findFirst({
        where: { usuarioId },
        orderBy: { creadoEn: "desc" },
        select: { conversacionId: true },
      });
      return ultima?.conversacionId ?? null;
    },

    contarMensajesDeLaPersona(usuarioId, desde) {
      return prisma.asistenteMensaje.count({
        where: {
          usuarioId,
          rol: "persona",
          creadoEn: { gte: aInstante(desde) },
        },
      });
    },

    async recortarConversaciones(usuarioId, conservar) {
      const conversaciones = await prisma.asistenteMensaje.groupBy({
        by: ["conversacionId"],
        where: { usuarioId },
        _max: { creadoEn: true },
        orderBy: { _max: { creadoEn: "desc" } },
      });
      const sobrantes = conversaciones
        .slice(conservar)
        .map(({ conversacionId }) => conversacionId);
      if (sobrantes.length === 0) {
        return;
      }
      await prisma.asistenteMensaje.deleteMany({
        where: { usuarioId, conversacionId: { in: sobrantes } },
      });
      await prisma.asistentePropuesta.deleteMany({
        where: { usuarioId, conversacionId: { in: sobrantes } },
      });
    },

    async crearPropuesta(p) {
      await prisma.asistentePropuesta.create({
        data: {
          id: p.id,
          usuarioId: p.usuarioId,
          conversacionId: p.conversacionId,
          accion: p.accion,
          argumentos: p.argumentos as Prisma.InputJsonValue,
          ficha: p.ficha as unknown as Prisma.InputJsonValue,
          estado: p.estado,
          venceEn: aInstante(p.venceEn),
          creadoEn: aInstante(p.creadoEn),
        },
      });
    },

    async propuestaPendiente(usuarioId) {
      const fila = await prisma.asistentePropuesta.findFirst({
        where: { usuarioId, estado: "pendiente" },
        orderBy: { creadoEn: "desc" },
      });
      return fila === null ? null : aPropuesta(fila);
    },

    async propuestaPorId(id) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) {
        return null;
      }
      const fila = await prisma.asistentePropuesta.findUnique({
        where: { id },
      });
      return fila === null ? null : aPropuesta(fila);
    },

    async resolverPropuesta({ id, de, a, en, resultado }) {
      const { count } = await prisma.asistentePropuesta.updateMany({
        where: { id, estado: de },
        data: { estado: a, resueltaEn: aInstante(en), resultado },
      });
      return count === 1;
    },
  };
}
