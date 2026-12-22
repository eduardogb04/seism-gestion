/**
 * `GET /api/sesion`: ¿la cookie de este pedido es de una sesión vigente? 204 si
 * lo es, 401 si no, sin decir de quién. La consulta el servidor web de adelante
 * antes de dejar pasar un cuerpo grande: Next lo junta entero en memoria antes
 * de que la app pueda rechazarlo (`src/proxy.ts`).
 */

import { sesionActual } from "../../(auth)/sesion-de-cookie.ts";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const vigente = (await sesionActual()) !== null;
  return new Response(null, {
    status: vigente ? 204 : 401,
    headers: { "Cache-Control": "no-store" },
  });
}
