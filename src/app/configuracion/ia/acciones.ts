"use server";

/**
 * Guardar el modelo y el tope de IA (A1): solo administradores, y el actor
 * sale de la sesión, no del formulario. Vuelve a la misma pantalla con el
 * resultado en la dirección (`?guardado=1` o `?error=`).
 */

import { redirect } from "next/navigation.js";
import { guardarConfiguracionIa } from "../../../server/ia/panel.ts";
import { accesoDeAdministrador } from "../../(auth)/sesion-actual.ts";

const RUTA = "/configuracion/ia";

export async function guardarIa(formulario: FormData): Promise<void> {
  const acceso = await accesoDeAdministrador();
  if (acceso.tipo !== "permitido") {
    redirect(
      `${RUTA}?error=${encodeURIComponent("Solo un administrador puede cambiar esto.")}`,
    );
  }
  const modelo = formulario.get("modelo");
  const modeloAsistente = formulario.get("modeloAsistente");
  const tope = formulario.get("tope");
  const cuit = formulario.get("cuit");
  const error = await guardarConfiguracionIa(
    acceso.sesion.usuario.id,
    typeof modelo === "string" ? modelo : "",
    typeof modeloAsistente === "string" ? modeloAsistente : "",
    typeof tope === "string" ? tope : "",
    typeof cuit === "string" ? cuit : "",
  );
  redirect(
    error === null
      ? `${RUTA}?guardado=1`
      : `${RUTA}?error=${encodeURIComponent(error)}`,
  );
}
