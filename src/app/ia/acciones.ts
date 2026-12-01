"use server";

/**
 * Las acciones de lectura de documentos con IA (A1). Reciben lo que armó el
 * navegador (imágenes JPEG de hasta dos páginas y, si lo encontró, el texto
 * del QR) y devuelven los datos para completar el formulario. **No guardan
 * nada**: la persona revisa y guarda con el botón de siempre. El nombre del
 * archivo no llega acá ni al modelo.
 */

import {
  type ImagenRecibida,
  type LecturaDeEgreso,
  type LecturaDeRetencion,
  leerCertificadoDeRetencion,
  leerComprobanteDeEgreso,
  type Rechazo,
} from "../../server/ia/leer-comprobante.ts";
import { sesionActual } from "../(auth)/sesion-de-cookie.ts";

const SIN_SESION: Rechazo = {
  ok: false,
  mensaje: "Tu sesión venció: volvé a ingresar.",
};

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

export async function leerComprobante(
  formulario: FormData,
): Promise<LecturaDeEgreso | Rechazo> {
  const sesion = await sesionActual();
  if (sesion === null) {
    return SIN_SESION;
  }
  return leerComprobanteDeEgreso({
    sesion: { usuarioId: sesion.usuario.id, rol: sesion.usuario.rol },
    imagenes: await imagenesDe(formulario),
    textoQr: textoDe(formulario, "qr"),
    egresoId: textoDe(formulario, "egresoId"),
  });
}

export async function leerCertificado(
  formulario: FormData,
): Promise<LecturaDeRetencion | Rechazo> {
  const sesion = await sesionActual();
  const facturaId = textoDe(formulario, "facturaId");
  if (sesion === null) {
    return SIN_SESION;
  }
  if (facturaId === null) {
    return { ok: false, mensaje: "Falta la factura que se cobra." };
  }
  return leerCertificadoDeRetencion({
    sesion: { usuarioId: sesion.usuario.id, rol: sesion.usuario.rol },
    imagenes: await imagenesDe(formulario),
    facturaId,
  });
}
