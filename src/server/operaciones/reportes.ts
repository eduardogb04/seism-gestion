/**
 * Operaciones de Reportar un problema (R16). Mandar un reporte y ver los
 * propios, cualquier persona con sesión; ver todos y responder, solo
 * administradores (cada operación lo exige de nuevo con el rol del llamador).
 */

import { z } from "zod";
import { ESTADOS, esEstado, TIPOS } from "../../dominio/reportes/reportes.ts";
import {
  crearReporte,
  ErrorDeReportes,
  listarMios,
  listarTodos,
  personasQueReportaron,
  responder,
} from "../reportes.ts";
import { exigirAdministrador, jsonPlano, rechazoDeMensaje } from "./ayudas.ts";
import { definirOperacion, type Operacion } from "./operacion.ts";

/** Lo que `ErrorDeReportes` le dice a la persona sale como rechazo; el resto sigue de largo. */
async function conMensaje<T>(trabajo: () => Promise<T>): Promise<T> {
  try {
    return await trabajo();
  } catch (error) {
    if (error instanceof ErrorDeReportes) {
      throw rechazoDeMensaje(error.message);
    }
    throw error;
  }
}

export const enviarReporte = definirOperacion({
  nombre: "reportes.enviar",
  descripcion:
    "Manda un reporte sobre el sistema: tipo (problema, sugerencia o duda), el texto, la urgencia si es un problema, la pantalla desde la que se manda y su contexto. Puede llevar una captura de imagen. Lo puede mandar cualquier persona con sesión.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      tipo: z.string().max(20),
      // Pasa de lo que acepta el caso de uso para que él explique el límite.
      texto: z.string().max(20_000),
      urgencia: z.string().max(20).nullable().optional(),
      ruta: z.string().max(500),
      tituloPantalla: z.string().max(200),
      contexto: z.unknown().optional(),
    })
    .strict(),
  adjunto: "opcional",
  async ejecutar({ actor }, entrada, captura) {
    const id = await conMensaje(() =>
      crearReporte(actor, {
        tipo: entrada.tipo,
        texto: entrada.texto,
        urgencia: entrada.urgencia ?? null,
        ruta: entrada.ruta,
        tituloPantalla: entrada.tituloPantalla,
        contexto: entrada.contexto ?? {},
        captura,
      }),
    );
    return { id };
  },
});

export const responderReporte = definirOperacion({
  nombre: "reportes.responder",
  descripcion:
    "Cambia el estado (nuevo, visto, en_curso, resuelto o descartado) y la respuesta de un reporte, por su id. Solo para administradores.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      id: z.string().max(64),
      estado: z.string().max(20),
      respuesta: z.string().max(20_000).optional(),
    })
    .strict(),
  async ejecutar(llamador, { id, estado, respuesta }) {
    exigirAdministrador(llamador);
    await conMensaje(() =>
      responder(llamador.actor, id, estado, respuesta ?? ""),
    );
    return { ok: true as const };
  },
});

export const listarReportes = definirOperacion({
  nombre: "reportes.listar",
  descripcion:
    "Lista los reportes de todas las personas, los más nuevos primero. Sin estado, solo los pendientes (nuevo y visto); con estado todos, sin filtrar. Admite filtrar por tipo y por persona. Solo para administradores. No marca nada como visto.",
  tipo: "lectura",
  usaIa: false,
  entrada: z
    .object({
      estado: z.enum([...ESTADOS, "todos"]).optional(),
      tipo: z.enum(TIPOS).optional(),
      usuarioId: z.string().max(64).optional(),
    })
    .strict(),
  async ejecutar(llamador, { estado, tipo, usuarioId }) {
    exigirAdministrador(llamador);
    const estados =
      estado === "todos"
        ? []
        : estado !== undefined && esEstado(estado)
          ? [estado]
          : (["nuevo", "visto"] as const);
    const [reportes, personas] = await Promise.all([
      listarTodos({
        estados,
        tipo: tipo ?? null,
        usuarioId: usuarioId ?? null,
      }),
      personasQueReportaron(),
    ]);
    return jsonPlano({ reportes, personas });
  },
});

export const listarMisReportes = definirOperacion({
  nombre: "reportes.listar_mios",
  descripcion:
    "Lista los reportes que mandó la persona que consulta, con su estado y la respuesta si la hay.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object({}).strict(),
  async ejecutar({ actor }) {
    return jsonPlano(await listarMios(actor.usuarioId));
  },
});

export const OPERACIONES_DE_REPORTES: readonly Operacion[] = [
  enviarReporte,
  responderReporte,
  listarReportes,
  listarMisReportes,
];
