"use server";

/**
 * Las acciones de lectura de documentos con IA (A1). Reciben lo que armó el
 * navegador (imágenes JPEG de hasta dos páginas y, si lo encontró, el texto
 * del QR) y devuelven los datos para completar el formulario. **No guardan
 * nada**: la persona revisa y guarda con el botón de siempre. El nombre del
 * archivo no llega acá ni al modelo.
 */

import { pantallaDeCodigo } from "../../casos-uso/sesion/errores.ts";
import {
  type ImagenRecibida,
  type LecturaDeEgreso,
  type LecturaDeRetencion,
  leerCertificadoDeRetencion,
  leerComprobanteDeEgreso,
  type Rechazo,
} from "../../server/ia/leer-comprobante.ts";
import { conActorDeSesion } from "../(auth)/sesion-actual.ts";
import { sesionActual } from "../(auth)/sesion-de-cookie.ts";

async function imagenesDe(formulario: FormData): Promise<ImagenRecibida[]> {
  const imagenes: ImagenRecibida[] = [];
  for (const valor of formulario.getAll("imagen")) {
    if (typeof valor !== "string") {
      imagenes.push({ bytes: new Uint8Array(await valor.arrayBuffer()) });
    }
  }
  return imagenes;
}

function textoDe(formulario: FormData, campo: string): string | null {
  const valor = formulario.get(campo);
  return typeof valor === "string" && valor !== "" ? valor : null;
}

/** Corre la lectura con la persona de la sesión (el actor sale solo de ahí) y su rol. */
async function conPersona<T>(
  trabajo: (persona: {
    readonly usuarioId: string;
    readonly rol: string;
  }) => Promise<T | Rechazo>,
): Promise<T | Rechazo> {
  const resultado = await conActorDeSesion(async (actor) => {
    const sesion = await sesionActual();
    if (actor.tipo !== "persona" || sesion === null) {
      return {
        ok: false,
        mensaje: "Tu sesión venció: volvé a ingresar.",
      } as const;
    }
    return trabajo({ usuarioId: actor.usuarioId, rol: sesion.usuario.rol });
  });
  if (!resultado.ok) {
    return { ok: false, mensaje: pantallaDeCodigo(resultado.codigo).mensaje };
  }
  return resultado.valor;
}

export async function leerComprobante(
  formulario: FormData,
): Promise<LecturaDeEgreso | Rechazo> {
  const imagenes = await imagenesDe(formulario);
  return conPersona((sesion) =>
    leerComprobanteDeEgreso({
      sesion,
      imagenes,
      textoQr: textoDe(formulario, "qr"),
      egresoId: textoDe(formulario, "egresoId"),
    }),
  );
}

export async function leerCertificado(
  formulario: FormData,
): Promise<LecturaDeRetencion | Rechazo> {
  const imagenes = await imagenesDe(formulario);
  const facturaId = textoDe(formulario, "facturaId");
  if (facturaId === null) {
    return { ok: false, mensaje: "Falta la factura que se cobra." };
  }
  return conPersona((sesion) =>
    leerCertificadoDeRetencion({ sesion, imagenes, facturaId }),
  );
}
