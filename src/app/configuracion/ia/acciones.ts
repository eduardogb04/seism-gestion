"use server";

/** Guardar el modelo y el tope de IA (A1): solo administradores; sale por la sesión, no por el formulario. */

import { refresh } from "next/cache.js";
import { evaluarAccesoDeAdministrador } from "../../../casos-uso/sesion/acceso.ts";
import { guardarConfiguracionIa } from "../../../server/ia/panel.ts";
import { sesionActual } from "../../(auth)/sesion-de-cookie.ts";

export type EstadoDeConfiguracionIa = {
  readonly error?: string;
  readonly guardado?: true;
};

export async function guardarIa(
  _previo: EstadoDeConfiguracionIa,
  formulario: FormData,
): Promise<EstadoDeConfiguracionIa> {
  const acceso = evaluarAccesoDeAdministrador(await sesionActual());
  if (acceso.tipo !== "permitido") {
    return { error: "Solo un administrador puede cambiar esto." };
  }
  const modelo = formulario.get("modelo");
  const tope = formulario.get("tope");
  const error = await guardarConfiguracionIa(
    acceso.sesion.usuario.id,
    typeof modelo === "string" ? modelo : "",
    typeof tope === "string" ? tope : "",
  );
  if (error !== null) {
    return { error };
  }
  await refresh();
  return { guardado: true };
}
