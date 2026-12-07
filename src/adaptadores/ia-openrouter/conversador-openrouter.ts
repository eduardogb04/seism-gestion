/**
 * Adaptador de conversación con herramientas (A2) sobre OpenRouter. Le ofrece
 * al modelo SOLO las herramientas que le pasan (`tools`), devuelve lo que
 * contestó sin ejecutar nada y el costo real (`usage.cost`). La llave sale
 * del entorno al armar y no se escribe en ningún log ni error.
 */
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import type {
  AdaptadorConversacionIa,
  LlamadaDelModelo,
  MensajeParaModelo,
} from "../../puertos/asistente.ts";
import type { LectorConfiguracion } from "../../puertos/repositorios/configuracion.ts";

const URL_OPENROUTER = "https://openrouter.ai/api/v1/chat/completions";
const TIEMPO_MAXIMO_MS = 60_000;
export const CLAVE_MODELO_ASISTENTE = "ia.modelo.asistente";
const MODELO_POR_DEFECTO = "google/gemini-2.5-flash-lite";

export type OpcionesConversador = {
  readonly llave: string;
  readonly configuracion: LectorConfiguracion;
  readonly pedir?: typeof fetch;
};

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function mensajeDeApi(mensaje: MensajeParaModelo): Record<string, unknown> {
  switch (mensaje.rol) {
    case "assistant":
      return {
        role: "assistant",
        content: mensaje.contenido,
        ...(mensaje.llamadas.length === 0
          ? {}
          : {
              tool_calls: mensaje.llamadas.map((l) => ({
                id: l.id,
                type: "function",
                function: { name: l.nombre, arguments: l.argumentos },
              })),
            }),
      };
    case "tool":
      return {
        role: "tool",
        tool_call_id: mensaje.llamadaId,
        content: mensaje.contenido,
      };
    default:
      return { role: mensaje.rol, content: mensaje.contenido };
  }
}

export function crearConversadorOpenRouter(
  opciones: OpcionesConversador,
): AdaptadorConversacionIa {
  const pedir = opciones.pedir ?? fetch;
  return {
    async conversar(pregunta) {
      const modelo =
        (await opciones.configuracion.leer(CLAVE_MODELO_ASISTENTE)) ??
        MODELO_POR_DEFECTO;
      const intentar = async (): Promise<{
        respuesta: Response;
        texto: string;
      }> => {
        let respuesta: Response;
        try {
          respuesta = await pedir(URL_OPENROUTER, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${opciones.llave}`,
              "Content-Type": "application/json",
              "X-Title": "SeisM Gestion",
            },
            body: JSON.stringify({
              model: modelo,
              temperature: 0,
              max_tokens: 700,
              usage: { include: true },
              messages: pregunta.mensajes.map(mensajeDeApi),
              tools: pregunta.herramientas.map((h) => ({
                type: "function",
                function: {
                  name: h.nombre,
                  description: h.descripcion,
                  parameters: h.parametros,
                },
              })),
              tool_choice: "auto",
              // Con dos llamadas a la vez Gemini devolvía vacío en la vuelta siguiente (07/12).
              parallel_tool_calls: false,
            }),
            signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
          });
        } catch (causa) {
          throw nuevoError(
            catalogo.IA_0003,
            {
              motivo:
                causa instanceof Error && causa.name === "TimeoutError"
                  ? "el proveedor no respondió en 60 segundos"
                  : "no se pudo conectar con el proveedor",
            },
            causa,
          );
        }
        return { respuesta, texto: await respuesta.text() };
      };
      // Un 5xx (por ejemplo «respuesta vacía» del proveedor) se reintenta una vez.
      let { respuesta, texto } = await intentar();
      if (respuesta.status >= 500) {
        ({ respuesta, texto } = await intentar());
      }
      let json: unknown = null;
      try {
        json = JSON.parse(texto);
      } catch {
        json = null;
      }
      if (!respuesta.ok || !esObjeto(json)) {
        throw nuevoError(catalogo.IA_0003, {
          motivo: "el proveedor rechazó el pedido",
          estado: respuesta.status,
          respuesta: texto.replace(/\s+/g, " ").slice(0, 200),
        });
      }
      const opcion = Array.isArray(json.choices) ? json.choices[0] : undefined;
      const mensaje = esObjeto(opcion) ? opcion.message : undefined;
      if (!esObjeto(mensaje)) {
        throw nuevoError(catalogo.IA_0003, {
          motivo: "el proveedor no devolvió un mensaje",
          estado: respuesta.status,
        });
      }
      const llamadas: LlamadaDelModelo[] = Array.isArray(mensaje.tool_calls)
        ? mensaje.tool_calls.flatMap((item: unknown, posicion: number) => {
            if (!esObjeto(item) || !esObjeto(item.function)) {
              return [];
            }
            const { name, arguments: argumentos } = item.function;
            return typeof name === "string"
              ? [
                  {
                    id:
                      typeof item.id === "string" && item.id !== ""
                        ? item.id
                        : `llamada-${posicion}`,
                    nombre: name,
                    argumentos:
                      typeof argumentos === "string" ? argumentos : "",
                  },
                ]
              : [];
          })
        : [];
      const uso = esObjeto(json.usage) ? json.usage : {};
      const tokens =
        typeof uso.total_tokens === "number" ? Math.round(uso.total_tokens) : 0;
      const costoUsd =
        typeof uso.cost === "number" && uso.cost >= 0
          ? uso.cost
          : (tokens * 0.4) / 1_000_000;
      return {
        contenido: typeof mensaje.content === "string" ? mensaje.content : null,
        llamadas,
        modelo: typeof json.model === "string" ? json.model : modelo,
        versionPrompt: pregunta.versionPrompt,
        costoMicroUsd: BigInt(Math.round(costoUsd * 1_000_000)),
        tokens,
      };
    },
  };
}
