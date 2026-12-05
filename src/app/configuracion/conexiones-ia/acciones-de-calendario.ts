"use server";

/**
 * El enlace de suscripción del calendario (O6), desde «Mis conexiones».
 * Pasan por el registro de operaciones: la persona sale de la sesión.
 */

import { refresh } from "next/cache.js";
import * as operaciones from "../../../server/operaciones/calendario.ts";
import { ejecutarDesdePantalla } from "../../_ui/operacion-desde-pantalla.ts";
import { volverEnElLugar } from "../../_ui/volver-en-el-lugar.ts";

const RUTA = "/configuracion/conexiones-ia";

export type EnlaceGenerado =
  | { readonly ok: true; readonly url: string }
  | { readonly ok: false; readonly mensaje: string };

/** Devuelve la dirección (la única vez que se ve) para mostrarla en la pantalla. */
export async function generarEnlaceDelCalendario(): Promise<EnlaceGenerado> {
  const resultado = await ejecutarDesdePantalla(
    operaciones.generarEnlaceDeSuscripcion,
    {},
  );
  if (!resultado.ok) {
    return { ok: false, mensaje: resultado.mensaje };
  }
  refresh();
  return { ok: true, url: resultado.valor.url };
}

export async function cortarEnlaceDelCalendario(): Promise<void> {
  await ejecutarDesdePantalla(operaciones.cortarEnlaceDeSuscripcion, {});
  await volverEnElLugar(RUTA);
}
