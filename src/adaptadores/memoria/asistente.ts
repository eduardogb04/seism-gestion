/**
 * `RepositorioAsistente` en memoria (A2): para los tests del asistente, sin
 * base de datos. Hace lo mismo que el de Prisma, incluida la resolución
 * atómica de una propuesta (nunca se resuelve dos veces).
 */
import { esAnterior } from "../../dominio/compartido/reloj.ts";
import type {
  MensajeGuardado,
  Propuesta,
  RepositorioAsistente,
} from "../../puertos/asistente.ts";

export function crearRepositorioAsistenteMemoria(): RepositorioAsistente & {
  propuestas(): readonly Propuesta[];
  mensajes(): readonly MensajeGuardado[];
} {
  const mensajes: MensajeGuardado[] = [];
  const propuestas = new Map<string, Propuesta>();
  let contador = 0;

  return {
    agregarMensaje(m) {
      contador += 1;
      const id = `m-${contador}`;
      mensajes.push({
        id,
        usuarioId: m.usuarioId,
        conversacionId: m.conversacionId,
        rol: m.rol,
        contenido: structuredClone(m.contenido),
        creadoEn: m.en,
      });
      return Promise.resolve(id);
    },
    mensajesDe(usuarioId, conversacionId, cantidad) {
      return Promise.resolve(
        mensajes
          .filter(
            (m) =>
              m.usuarioId === usuarioId && m.conversacionId === conversacionId,
          )
          .slice(-cantidad),
      );
    },
    conversacionEsDe(usuarioId, conversacionId) {
      return Promise.resolve(
        mensajes.some(
          (m) =>
            m.usuarioId === usuarioId && m.conversacionId === conversacionId,
        ),
      );
    },
    ultimaConversacion(usuarioId) {
      const propios = mensajes.filter((m) => m.usuarioId === usuarioId);
      return Promise.resolve(propios.at(-1)?.conversacionId ?? null);
    },
    contarMensajesDeLaPersona(usuarioId, desde) {
      return Promise.resolve(
        mensajes.filter(
          (m) =>
            m.usuarioId === usuarioId &&
            m.rol === "persona" &&
            !esAnterior(m.creadoEn, desde),
        ).length,
      );
    },
    recortarConversaciones(usuarioId, conservar) {
      const orden: string[] = [];
      for (const m of [...mensajes].reverse()) {
        if (m.usuarioId === usuarioId && !orden.includes(m.conversacionId)) {
          orden.push(m.conversacionId);
        }
      }
      const sobrantes = new Set(orden.slice(conservar));
      for (let i = mensajes.length - 1; i >= 0; i -= 1) {
        const m = mensajes[i];
        if (
          m !== undefined &&
          m.usuarioId === usuarioId &&
          sobrantes.has(m.conversacionId)
        ) {
          mensajes.splice(i, 1);
        }
      }
      return Promise.resolve();
    },
    crearPropuesta(p) {
      propuestas.set(p.id, p);
      return Promise.resolve();
    },
    propuestaPendiente(usuarioId) {
      const pendientes = [...propuestas.values()].filter(
        (p) => p.usuarioId === usuarioId && p.estado === "pendiente",
      );
      return Promise.resolve(pendientes.at(-1) ?? null);
    },
    propuestaPorId(id) {
      return Promise.resolve(propuestas.get(id) ?? null);
    },
    resolverPropuesta({ id, de, a }) {
      const actual = propuestas.get(id);
      if (actual === undefined || actual.estado !== de) {
        return Promise.resolve(false);
      }
      propuestas.set(id, { ...actual, estado: a });
      return Promise.resolve(true);
    },
    propuestas: () => [...propuestas.values()],
    mensajes: () => mensajes,
  };
}
