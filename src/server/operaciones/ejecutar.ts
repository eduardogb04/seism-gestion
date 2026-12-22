/** Corre una operación: valida la entrada, ejecuta y traduce los rechazos conocidos. */

import type { z } from "zod";
import type { ErroresPorCampo } from "../../casos-uso/abm/abm.ts";
import type { ArchivoSubido } from "../../casos-uso/documentos/documentos.ts";
import {
  codigoDeError,
  pantallaDeCodigo,
} from "../../casos-uso/sesion/errores.ts";
import type { Codigo } from "../../dominio/compartido/errores/catalogo.ts";
import {
  type ArchivosPorFila,
  type Llamador,
  type Operacion,
  RechazoPorCampos,
} from "./operacion.ts";

export type ResultadoDeOperacion<S> =
  | { readonly ok: true; readonly valor: S }
  | {
      readonly ok: false;
      readonly codigo: Codigo | "ENTRADA";
      readonly mensaje: string;
      readonly errores?: ErroresPorCampo;
    };

/** Un mensaje por campo: el primer problema de cada uno; los campos de más van en `_`. */
export function erroresDe(error: z.ZodError): ErroresPorCampo {
  const errores: Record<string, string> = {};
  for (const problema of error.issues) {
    if (problema.code === "unrecognized_keys") {
      errores._ ??= `Campo no permitido: ${problema.keys.join(", ")}`;
      continue;
    }
    const campo = String(problema.path[0] ?? "_");
    // El tope de largo llega a la pantalla: en castellano, salvo que el esquema traiga su mensaje.
    errores[campo] ??=
      problema.code === "too_big" &&
      problema.origin === "string" &&
      problema.message.startsWith("Too big")
        ? `Es demasiado largo: hasta ${problema.maximum} caracteres.`
        : problema.message;
  }
  return errores;
}

const ENTRADA_INVALIDA = "Revisá los datos.";

export async function ejecutarOperacion<E extends z.ZodObject, S>(
  op: Operacion<E, S>,
  llamador: Llamador,
  entradaCruda: unknown,
  adjunto: ArchivoSubido | null = null,
  porFila: ArchivosPorFila = {},
): Promise<ResultadoDeOperacion<S>> {
  const uso = op.adjunto ?? "no";
  if (op.adjuntosPorFila !== true && Object.keys(porFila).length > 0) {
    return {
      ok: false,
      codigo: "ENTRADA",
      mensaje: ENTRADA_INVALIDA,
      errores: { archivo: "Esta operación no recibe archivos por fila." },
    };
  }
  if (uso === "no" && adjunto !== null) {
    return {
      ok: false,
      codigo: "ENTRADA",
      mensaje: ENTRADA_INVALIDA,
      errores: { archivo: "Esta operación no recibe archivos." },
    };
  }
  if (uso === "obligatorio" && adjunto === null) {
    return {
      ok: false,
      codigo: "ENTRADA",
      mensaje: ENTRADA_INVALIDA,
      errores: { archivo: "Falta el archivo." },
    };
  }
  const leida = op.entrada.safeParse(entradaCruda);
  if (!leida.success) {
    return {
      ok: false,
      codigo: "ENTRADA",
      mensaje: ENTRADA_INVALIDA,
      errores: erroresDe(leida.error),
    };
  }
  try {
    return {
      ok: true,
      valor: await op.ejecutar(llamador, leida.data, adjunto, porFila),
    };
  } catch (error) {
    if (error instanceof RechazoPorCampos) {
      return {
        ok: false,
        codigo: "ENTRADA",
        mensaje: ENTRADA_INVALIDA,
        errores: error.errores,
      };
    }
    const codigo = codigoDeError(error);
    if (codigo === null) {
      throw error;
    }
    return { ok: false, codigo, mensaje: pantallaDeCodigo(codigo).mensaje };
  }
}
