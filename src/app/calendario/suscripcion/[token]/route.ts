/**
 * El feed iCal de suscripción (O6): pública en `proxy.ts`, se autentica solo
 * con el token del enlace. Token inexistente, revocado o de una persona dada de
 * baja: 404 igual, sin decir por qué.
 */

import { feedDeToken } from "../../../../server/calendario-suscripcion.ts";

export async function GET(
  pedido: Request,
  { params }: { readonly params: Promise<{ readonly token: string }> },
): Promise<Response> {
  const { token } = await params;
  const ics = await feedDeToken(token, pedido);
  if (ics === null) {
    return new Response(null, { status: 404 });
  }
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Cache-Control": "private, max-age=900",
    },
  });
}
