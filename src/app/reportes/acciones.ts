"use server";

/**
 * Las acciones de Reportar un problema (R16). Mandar un reporte lo puede
 * cualquier persona con sesión; responder y cambiar de estado, solo
 * administradores (se exige de nuevo acá: ocultar un botón no protege nada).
 */

import type { ErroresPorCampo } from "../../casos-uso/abm/abm.ts";
import { pantallaDeCodigo } from "../../casos-uso/sesion/errores.ts";
import {
  crearReporte,
  ErrorDeReportes,
  responder,
} from "../../server/reportes.ts";
import type { EstadoFormulario } from "../_ui/formulario-abm.tsx";
import { volverEnElLugar } from "../_ui/volver-en-el-lugar.ts";
import {
  accesoDeAdministrador,
  conActorDeSesion,
} from "../(auth)/sesion-actual.ts";
import { archivoSubidoEn, escritoEn } from "../catalogo/_abm/escrito.ts";

export type ResultadoDeEnvio =
  | { readonly ok: true }
  | { readonly ok: false; readonly mensaje: string };

/** Lo manda la ventana de «Reportar un problema»: el texto, el contexto y, si hay, la imagen. */
export async function enviarReporte(
  formulario: FormData,
): Promise<ResultadoDeEnvio> {
  const texto = (campo: string) => {
    const valor = formulario.get(campo);
    return typeof valor === "string" ? valor : "";
  };
  let contexto: unknown = {};
  try {
    contexto = JSON.parse(texto("contexto"));
  } catch {
    contexto = {};
  }
  const captura = await archivoSubidoEn(formulario);
  const urgencia = texto("urgencia");
  try {
    const resultado = await conActorDeSesion((actor) =>
      crearReporte(actor, {
        tipo: texto("tipo"),
        texto: texto("texto"),
        urgencia: urgencia === "" ? null : urgencia,
        ruta: texto("ruta"),
        tituloPantalla: texto("tituloPantalla"),
        contexto,
        captura,
      }),
    );
    if (!resultado.ok) {
      return { ok: false, mensaje: pantallaDeCodigo(resultado.codigo).mensaje };
    }
    return { ok: true };
  } catch (error) {
    if (error instanceof ErrorDeReportes) {
      return { ok: false, mensaje: error.message };
    }
    throw error;
  }
}

const LISTA = "/configuracion/reportes";

/** Cambia el estado y la respuesta de un reporte (administradores). */
export async function responderReporte(
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const acceso = await accesoDeAdministrador();
  if (acceso.tipo === "prohibido") {
    return { escrito, errores: {}, error: acceso.error };
  }
  try {
    await responder(
      acceso.actor,
      id,
      escrito.estado ?? "",
      escrito.respuesta ?? "",
    );
  } catch (error) {
    if (error instanceof ErrorDeReportes) {
      const errores: ErroresPorCampo = { respuesta: error.message };
      return { escrito, errores };
    }
    throw error;
  }
  await volverEnElLugar(LISTA, { conParametros: true });
  return { escrito, errores: {}, hecho: true };
}
