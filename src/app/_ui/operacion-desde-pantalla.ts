/**
 * La puerta de las acciones de pantalla al registro de operaciones: la
 * persona y su rol salen **solo** de la sesión validada, nunca de un campo.
 */

import { redirect } from "next/navigation.js";
import type { z } from "zod";
import type { Escrito } from "../../casos-uso/abm/definicion.ts";
import type { ArchivoSubido } from "../../casos-uso/documentos/documentos.ts";
import { actorDeSesion } from "../../casos-uso/sesion/acceso.ts";
import {
  ejecutarOperacion,
  type ResultadoDeOperacion,
} from "../../server/operaciones/ejecutar.ts";
import type {
  ArchivosPorFila,
  Operacion,
} from "../../server/operaciones/operacion.ts";
import { DESTINO_SIN_SESION, sesionExigida } from "../(auth)/sesion-actual.ts";

/** Arma el `Llamador` con la sesión (sin sesión redirige a AUT-0002) y corre la operación. */
export async function ejecutarDesdePantalla<E extends z.ZodObject, S>(
  op: Operacion<E, S>,
  entradaCruda: unknown,
  adjunto: ArchivoSubido | null = null,
  porFila: ArchivosPorFila = {},
): Promise<ResultadoDeOperacion<S>> {
  const sesion = await sesionExigida();
  const actor = actorDeSesion(sesion);
  if (actor.tipo !== "persona") {
    redirect(DESTINO_SIN_SESION);
  }
  const resultado = await ejecutarOperacion(
    op,
    { actor, rol: sesion.usuario.rol },
    entradaCruda,
    adjunto,
    porFila,
  );
  if (!resultado.ok && resultado.codigo === "AUT-0002") {
    redirect(DESTINO_SIN_SESION);
  }
  return resultado;
}

/** Del `Escrito` de un formulario, solo las claves que declara el esquema (Next agrega campos propios). */
export function soloCamposDe(
  esquema: z.ZodObject,
  escrito: Escrito,
): Record<string, string> {
  const campos: Record<string, string> = {};
  for (const clave of Object.keys(esquema.shape)) {
    const valor = escrito[clave];
    if (valor !== undefined) {
      campos[clave] = valor;
    }
  }
  return campos;
}
