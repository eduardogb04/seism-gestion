/**
 * Adaptador real del puerto de IA (A1): OpenRouter, una llave y cualquier
 * modelo. Solo habla con `https://openrouter.ai/api/v1/chat/completions`; no
 * le da herramientas al modelo ni sigue ningún enlace. Devuelve la salida
 * **cruda** (la valida `interpretar`) y el costo real que informa el
 * proveedor (`usage.cost`, en dólares) en micro-dólares.
 *
 * La llave sale del entorno al armar y no se escribe en ningún log ni error:
 * los errores llevan el estado HTTP y un resumen corto de la respuesta, nunca
 * lo que se mandó.
 */
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import type {
  AdaptadorIa,
  PreguntaIa,
  RespuestaIa,
  ValorJson,
} from "../../puertos/ia.ts";
import type { LectorConfiguracion } from "../../puertos/repositorios/configuracion.ts";

const URL_OPENROUTER = "https://openrouter.ai/api/v1/chat/completions";
/** Una lectura tarda de 5 a 10 segundos: pasado esto está trabada, y se pide de nuevo. */
const TIEMPO_MAXIMO_MS = 35_000;
/** Una demora, un corte o una saturación del proveedor se reintentan una vez. */
const INTENTOS = 2;
const esPasajero = (estado: number) => estado === 429 || estado >= 500;
const MODELO_POR_DEFECTO = "openai/gpt-6-luna";
/**
 * Tope de la respuesta (razonamiento incluido). Sin él, el proveedor reserva
 * saldo para la respuesta más larga posible del modelo y rechaza el pedido
 * cuando el saldo es bajo o hay varias lecturas a la vez.
 */
const MAXIMO_DE_RESPUESTA = 8000;
const VERSION_SIN_PROMPT = "sin-version";

export type OpcionesOpenRouter = {
  readonly llave: string;
  readonly configuracion: LectorConfiguracion;
  /** Para pruebas: otra implementación de `fetch`. */
  readonly pedir?: typeof fetch;
};

/** La clave de configuración con el modelo de cada tipo de perfil. */
function claveDeModelo(perfil: string): string {
  return perfil.startsWith("lectura-")
    ? "ia.modelo.lectura"
    : "ia.modelo.defecto";
}

function mensajesDe(pregunta: PreguntaIa, instrucciones: string | undefined) {
  const usuario: unknown[] = [
    ...(pregunta.adjuntos ?? []).map(({ mime, base64 }) => ({
      type: "image_url",
      image_url: { url: `data:${mime};base64,${base64}` },
    })),
    { type: "text", text: pregunta.entrada },
  ];
  return [
    ...(instrucciones === undefined
      ? []
      : [{ role: "system", content: instrucciones }]),
    { role: "user", content: usuario },
  ];
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

/** El JSON que devolvió el modelo; si no se puede leer, el texto tal cual (Zod lo rechaza después). */
function salidaDe(contenido: string): ValorJson {
  const limpio = contenido
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  try {
    return JSON.parse(limpio) as ValorJson;
  } catch {
    return contenido;
  }
}

function resumen(texto: string): string {
  return texto.replace(/\s+/g, " ").slice(0, 200);
}

export function crearIaOpenRouter(opciones: OpcionesOpenRouter): AdaptadorIa {
  const pedir = opciones.pedir ?? fetch;

  async function llamar(
    cuerpo: Record<string, unknown>,
    intento = 1,
  ): Promise<{ estado: number; json: unknown; texto: string }> {
    let respuesta: Response;
    let texto: string;
    try {
      respuesta = await pedir(URL_OPENROUTER, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opciones.llave}`,
          "Content-Type": "application/json",
          "X-Title": "SeisM Gestion",
        },
        body: JSON.stringify(cuerpo),
        signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
      });
      texto = await respuesta.text();
    } catch (causa) {
      if (intento < INTENTOS) {
        return llamar(cuerpo, intento + 1);
      }
      throw nuevoError(
        catalogo.IA_0003,
        {
          motivo:
            causa instanceof Error && causa.name === "TimeoutError"
              ? "el proveedor no respondió a tiempo"
              : "no se pudo conectar con el proveedor",
        },
        causa,
      );
    }
    if (esPasajero(respuesta.status) && intento < INTENTOS) {
      return llamar(cuerpo, intento + 1);
    }
    let json: unknown = null;
    try {
      json = JSON.parse(texto);
    } catch {
      json = null;
    }
    return { estado: respuesta.status, json, texto };
  }

  return {
    async responder(pregunta): Promise<RespuestaIa> {
      const modelo =
        (await opciones.configuracion.leer(claveDeModelo(pregunta.perfil))) ??
        MODELO_POR_DEFECTO;
      const base = {
        model: modelo,
        temperature: 0,
        max_tokens: MAXIMO_DE_RESPUESTA,
        usage: { include: true },
      };
      const conEsquema = pregunta.esquemaJson !== undefined;
      let resultado = await llamar({
        ...base,
        messages: mensajesDe(pregunta, pregunta.instrucciones),
        response_format: conEsquema
          ? {
              type: "json_schema",
              json_schema: {
                name: "salida",
                strict: true,
                schema: pregunta.esquemaJson,
              },
            }
          : { type: "json_object" },
      });
      // El modelo no admite json_schema: se pide json_object con el esquema dicho en el prompt.
      if (resultado.estado === 400 && conEsquema) {
        const instrucciones = `${pregunta.instrucciones ?? ""}\n\nRespondé solo un objeto JSON que cumpla este esquema:\n${JSON.stringify(pregunta.esquemaJson)}`;
        resultado = await llamar({
          ...base,
          messages: mensajesDe(pregunta, instrucciones),
          response_format: { type: "json_object" },
        });
      }
      const { estado, json, texto } = resultado;
      if (estado < 200 || estado >= 300 || !esObjeto(json)) {
        throw nuevoError(catalogo.IA_0003, {
          motivo: "el proveedor rechazó el pedido",
          estado,
          respuesta: resumen(texto),
        });
      }
      const opcion = Array.isArray(json.choices) ? json.choices[0] : undefined;
      const mensaje = esObjeto(opcion) ? opcion.message : undefined;
      const contenido = esObjeto(mensaje) ? mensaje.content : undefined;
      if (typeof contenido !== "string") {
        throw nuevoError(catalogo.IA_0003, {
          motivo: "el proveedor no devolvió contenido",
          estado,
          respuesta: resumen(texto),
        });
      }
      const uso = esObjeto(json.usage) ? json.usage : {};
      const tokens =
        typeof uso.total_tokens === "number" ? Math.round(uso.total_tokens) : 0;
      // Sin `usage.cost` se estima por arriba (0,4 USD por millón de tokens) para no subcontar el tope.
      const costoUsd =
        typeof uso.cost === "number" && uso.cost >= 0
          ? uso.cost
          : (tokens * 0.4) / 1_000_000;
      return {
        salida: salidaDe(contenido),
        modelo: typeof json.model === "string" ? json.model : modelo,
        versionPrompt: pregunta.versionPrompt ?? VERSION_SIN_PROMPT,
        costoMicroUsd: BigInt(Math.round(costoUsd * 1_000_000)),
        tokens,
      };
    },
  };
}
