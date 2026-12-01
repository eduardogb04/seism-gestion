/**
 * Doble determinista de la conversación con herramientas (A2). Para tests:
 * cada vez que se lo llama, un guion (función de los mensajes recibidos)
 * decide qué contestar. Nunca toca la red.
 */
import type {
  AdaptadorConversacionIa,
  PreguntaConversacion,
  RespuestaConversacion,
} from "../../puertos/asistente.ts";

export type ContestacionDoble = Partial<
  Pick<RespuestaConversacion, "contenido" | "llamadas" | "costoMicroUsd">
>;

export function crearConversadorDoble(
  guion: (pregunta: PreguntaConversacion, llamada: number) => ContestacionDoble,
): AdaptadorConversacionIa & {
  llamadas(): number;
  preguntas(): readonly PreguntaConversacion[];
} {
  const recibidas: PreguntaConversacion[] = [];
  return {
    conversar(pregunta) {
      recibidas.push(pregunta);
      const c = guion(pregunta, recibidas.length - 1);
      return Promise.resolve({
        contenido: c.contenido ?? null,
        llamadas: c.llamadas ?? [],
        modelo: "doble",
        versionPrompt: pregunta.versionPrompt,
        costoMicroUsd: c.costoMicroUsd ?? 0n,
        tokens: 0,
      });
    },
    llamadas: () => recibidas.length,
    preguntas: () => recibidas,
  };
}
