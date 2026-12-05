/** `POST /oauth/token`: `authorization_code` (con PKCE) y `refresh_token` (rota). */

import { almacenPrisma } from "../../../server/mcp/almacen.ts";
import { errorOauth, json, opciones } from "../../../server/mcp/http.ts";
import { canjear, recursoDe } from "../../../server/mcp/oauth.ts";
import { urlPublica } from "../../../server/mcp/url-publica.ts";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const forma = new URLSearchParams(await request.text());
  const r = await canjear(
    almacenPrisma(),
    forma,
    recursoDe(urlPublica(request)),
    new Date(),
  );
  return r.ok ? json(r.valor) : errorOauth(r.error.error, r.error.descripcion);
}

export const OPTIONS = opciones;
