/**
 * La parte pura de las subidas en dos pasos (O4): el token, las reglas de
 * recepción y la lectura del cuerpo con tope. Sin base ni almacén, para poder
 * probarla sin nada alrededor.
 */

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { TOPE_DE_DOCUMENTO } from "../casos-uso/documentos/documentos.ts";

export const MINUTOS_DE_VIDA = 15;
/** Una subida vencida hace más de esto se marca vencida y se borra del almacén. */
export const MINUTOS_DE_GRACIA = 60;

export type EstadoDeSubida = "pendiente" | "recibida" | "usada" | "vencida";

/** 32 bytes aleatorios en base64url (43 caracteres). */
export function nuevoToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashDeToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Compara en tiempo constante el hash del token recibido con el guardado. */
export function tokenCoincide(token: string, hashGuardado: string): boolean {
  const a = Buffer.from(hashDeToken(token), "hex");
  const b = Buffer.from(hashGuardado, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export type SubidaParaRecibir = {
  readonly tokenHash: string;
  readonly estado: EstadoDeSubida;
  readonly expiraEn: Date;
  readonly tamanoDeclarado: number;
};

export type Veredicto =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly estado: 400 | 403 | 409 | 410 | 413;
      readonly mensaje: string;
    };

/** Las reglas previas a leer el cuerpo. `contentLength`: el header, si vino. */
export function evaluarRecepcion(
  subida: SubidaParaRecibir,
  token: string | null,
  ahora: Date,
  contentLength: number | null,
): Veredicto {
  if (token === null || !tokenCoincide(token, subida.tokenHash)) {
    return { ok: false, estado: 403, mensaje: "El enlace no es válido." };
  }
  if (subida.estado !== "pendiente") {
    return {
      ok: false,
      estado: 409,
      mensaje: "Este enlace ya se usó: pedí uno nuevo.",
    };
  }
  if (subida.expiraEn.getTime() <= ahora.getTime()) {
    return {
      ok: false,
      estado: 410,
      mensaje: "El enlace venció: pedí uno nuevo.",
    };
  }
  if (contentLength !== null) {
    if (contentLength > TOPE_DE_DOCUMENTO) {
      return {
        ok: false,
        estado: 413,
        mensaje: "El archivo pesa más de 100 MB.",
      };
    }
    if (contentLength !== subida.tamanoDeclarado) {
      return {
        ok: false,
        estado: 400,
        mensaje:
          "El tamaño no coincide con el que se declaró al pedir la subida.",
      };
    }
  }
  return { ok: true };
}

/** Lee el cuerpo contando bytes y corta apenas pasa de `tope`: `null` si se pasó. */
export async function leerConTope(
  cuerpo: ReadableStream<Uint8Array> | null,
  tope: number,
): Promise<Uint8Array | null> {
  if (cuerpo === null) {
    return new Uint8Array(0);
  }
  const trozos: Uint8Array[] = [];
  let total = 0;
  const lector = cuerpo.getReader();
  for (;;) {
    const { done, value } = await lector.read();
    if (done) {
      break;
    }
    total += value.length;
    if (total > tope) {
      await lector.cancel();
      return null;
    }
    trozos.push(value);
  }
  const bytes = new Uint8Array(total);
  let posicion = 0;
  for (const trozo of trozos) {
    bytes.set(trozo, posicion);
    posicion += trozo.length;
  }
  return bytes;
}
