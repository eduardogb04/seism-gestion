"use server";

/**
 * Guardar el modelo y el tope de IA (A1): solo administradores, y el actor
 * sale de la sesión, no del formulario. Vuelve a la misma pantalla con el
 * resultado en la dirección (`?guardado=1` o `?error=`).
 */

import { redirect } from "next/navigation.js";
import * as operaciones from "../../../server/operaciones/configuracion.ts";
import { ejecutarDesdePantalla } from "../../_ui/operacion-desde-pantalla.ts";

const RUTA = "/configuracion/ia";

export async function guardarIa(formulario: FormData): Promise<void> {
  const texto = (campo: string) => {
    const valor = formulario.get(campo);
    return typeof valor === "string" ? valor : "";
  };
  const resultado = await ejecutarDesdePantalla(operaciones.guardarIa, {
    modelo: texto("modelo"),
    modeloAsistente: texto("modeloAsistente"),
    tope: texto("tope"),
    cuit: texto("cuit"),
  });
  const error = resultado.ok
    ? null
    : resultado.codigo === "ENTRADA"
      ? (resultado.errores?._ ?? resultado.mensaje)
      : resultado.codigo === "AUT-0003"
        ? "Solo un administrador puede cambiar esto."
        : resultado.mensaje;
  redirect(
    error === null
      ? `${RUTA}?guardado=1`
      : `${RUTA}?error=${encodeURIComponent(error)}`,
  );
}
