/**
 * Cuánto cuerpo admite cada tipo de pedido, y la lectura con tope para las
 * rutas. Las rutas públicas con cuerpo quedan fuera del `matcher` de
 * `src/proxy.ts`, así que el tope lo ponen ellas mismas al leer.
 */

import { leerConTope } from "./subidas-nucleo.ts";

/** OAuth y las rutas sin archivos: formularios y JSON chicos. */
export const TOPE_DE_CUERPO_CHICO = 64 * 1024;
/** `/api/mcp`: los archivos no viajan por ahí. */
export const TOPE_DE_CUERPO_MCP = 2 * 1024 * 1024;
/** Server Actions con un documento adjunto (ver `next.config.ts`). */
export const TOPE_DE_CUERPO_CON_ARCHIVO = 101 * 1024 * 1024;

/** El `Content-Length` del pedido; `null` si no vino o no es un número. */
export function largoDeclarado(cabeceras: Headers): number | null {
  const largo = cabeceras.get("content-length");
  return largo !== null && /^\d+$/.test(largo) ? Number(largo) : null;
}

/**
 * El cuerpo entero, o `null` si pasa de `tope`: por lo que declara (sin leer
 * nada) o, si no lo declara o miente, contando los bytes.
 */
export async function leerCuerpoConTope(
  request: Request,
  tope: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if ((largoDeclarado(request.headers) ?? 0) > tope) {
    return null;
  }
  const bytes = await leerConTope(request.body, tope);
  return bytes as Uint8Array<ArrayBuffer> | null;
}
