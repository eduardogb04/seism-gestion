"use server";

/**
 * Avisos por mail (M1): el interruptor general y el mail de prueba (solo
 * administradores) y la casilla de cada persona. Vuelven a la misma pantalla
 * con el resultado en la dirección.
 */

import { redirect } from "next/navigation.js";
import * as operaciones from "../../../server/operaciones/configuracion.ts";
import { ejecutarDesdePantalla } from "../../_ui/operacion-desde-pantalla.ts";

const RUTA = "/configuracion/avisos-por-mail";

function volver(
  resultado:
    | { readonly ok: true }
    | { readonly ok: false; readonly codigo: string; readonly mensaje: string },
  listo: string,
): never {
  if (resultado.ok) {
    redirect(`${RUTA}?listo=${listo}`);
  }
  const error =
    resultado.codigo === "AUT-0003"
      ? "Solo un administrador puede cambiar esto."
      : resultado.mensaje;
  redirect(`${RUTA}?error=${encodeURIComponent(error)}`);
}

export async function guardarInterruptor(formulario: FormData): Promise<void> {
  const resultado = await ejecutarDesdePantalla(
    operaciones.guardarAvisosPorMail,
    { activo: formulario.get("activo") === "on" },
  );
  volver(resultado, "interruptor");
}

export async function mandarPrueba(): Promise<void> {
  const resultado = await ejecutarDesdePantalla(
    operaciones.mandarMailDePruebaOp,
    {},
  );
  volver(resultado, "prueba");
}

export async function guardarMiResumen(formulario: FormData): Promise<void> {
  const resultado = await ejecutarDesdePantalla(
    operaciones.guardarResumenPorMail,
    { recibir: formulario.get("recibir") === "on" },
  );
  volver(resultado, "resumen");
}
