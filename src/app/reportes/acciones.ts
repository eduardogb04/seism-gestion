"use server";

/**
 * Las acciones de Reportar un problema (R16). Mandar un reporte lo puede
 * cualquier persona con sesión; responder y cambiar de estado, solo
 * administradores (se exige de nuevo acá: ocultar un botón no protege nada).
 */

import { pantallaDeCodigo } from "../../casos-uso/sesion/errores.ts";
import * as operaciones from "../../server/operaciones/reportes.ts";
import type { EstadoFormulario } from "../_ui/formulario-abm.tsx";
import { ejecutarDesdePantalla } from "../_ui/operacion-desde-pantalla.ts";
import { volverEnElLugar } from "../_ui/volver-en-el-lugar.ts";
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
  const urgencia = texto("urgencia");
  const resultado = await ejecutarDesdePantalla(
    operaciones.enviarReporte,
    {
      tipo: texto("tipo"),
      texto: texto("texto"),
      urgencia: urgencia === "" ? null : urgencia,
      ruta: texto("ruta"),
      tituloPantalla: texto("tituloPantalla"),
      contexto,
    },
    await archivoSubidoEn(formulario),
  );
  if (!resultado.ok) {
    return {
      ok: false,
      mensaje:
        resultado.codigo === "ENTRADA"
          ? (resultado.errores?._ ??
            Object.values(resultado.errores ?? {})[0] ??
            resultado.mensaje)
          : resultado.mensaje,
    };
  }
  return { ok: true };
}

const LISTA = "/configuracion/reportes";

/** Cambia el estado y la respuesta de un reporte (administradores). */
export async function responderReporte(
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const resultado = await ejecutarDesdePantalla(operaciones.responderReporte, {
    id,
    estado: escrito.estado ?? "",
    respuesta: escrito.respuesta ?? "",
  });
  if (!resultado.ok) {
    return resultado.codigo === "ENTRADA"
      ? {
          escrito,
          errores: {
            respuesta:
              resultado.errores?._ ??
              Object.values(resultado.errores ?? {})[0] ??
              resultado.mensaje,
          },
        }
      : { escrito, errores: {}, error: pantallaDeCodigo(resultado.codigo) };
  }
  await volverEnElLugar(LISTA, { conParametros: true });
  return { escrito, errores: {}, hecho: true };
}
