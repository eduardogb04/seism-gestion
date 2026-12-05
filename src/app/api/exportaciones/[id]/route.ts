/**
 * La descarga de una exportación de datos (O7): `GET` con el token del enlace.
 * Pública en `proxy.ts`: se autentica con el token (un solo uso, 15 minutos).
 */

import { descargarExportacion } from "../../../../server/datos/exportaciones.ts";

export async function GET(
  pedido: Request,
  { params }: { readonly params: Promise<{ readonly id: string }> },
): Promise<Response> {
  const { id } = await params;
  const token = new URL(pedido.url).searchParams.get("t");
  const resultado = await descargarExportacion(id, token);
  if (!resultado.ok) {
    return Response.json(
      { ok: false, mensaje: resultado.mensaje },
      { status: resultado.estado, headers: { "Cache-Control": "no-store" } },
    );
  }
  return new Response(resultado.bytes as BodyInit, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${resultado.nombre}"`,
      "Cache-Control": "no-store",
    },
  });
}
