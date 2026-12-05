/**
 * La recepción de una subida en dos pasos (O4): `PUT` con el archivo como
 * cuerpo. Pública en `proxy.ts`: se autentica con el token del enlace (un solo
 * uso, 15 minutos). Lee el cuerpo contando bytes y corta a los 100 MB.
 */

import { recibirSubida } from "../../../../server/subidas.ts";

export async function PUT(
  pedido: Request,
  { params }: { readonly params: Promise<{ readonly id: string }> },
): Promise<Response> {
  const { id } = await params;
  const token = new URL(pedido.url).searchParams.get("t");
  const largo = pedido.headers.get("content-length");
  const contentLength =
    largo !== null && /^\d+$/.test(largo) ? Number(largo) : null;
  const resultado = await recibirSubida(id, token, contentLength, pedido.body);
  if (!resultado.ok) {
    return Response.json(
      { ok: false, mensaje: resultado.mensaje },
      { status: resultado.estado },
    );
  }
  return Response.json({
    ok: true,
    tamano: resultado.tamano,
    mensaje: "Archivo recibido.",
  });
}
