/** `POST /oauth/token`: `authorization_code` (con PKCE) y `refresh_token` (rota). */

import { almacenPrisma } from "../../../server/mcp/almacen.ts";
import {
  cuerpoDemasiadoGrande,
  errorOauth,
  json,
  opciones,
} from "../../../server/mcp/http.ts";
import { canjear, recursoDe } from "../../../server/mcp/oauth.ts";
import { urlPublica } from "../../../server/mcp/url-publica.ts";
import {
  leerCuerpoConTope,
  TOPE_DE_CUERPO_CHICO,
} from "../../../server/topes-de-cuerpo.ts";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const cuerpo = await leerCuerpoConTope(request, TOPE_DE_CUERPO_CHICO);
  if (cuerpo === null) {
    return cuerpoDemasiadoGrande();
  }
  const forma = new URLSearchParams(new TextDecoder().decode(cuerpo));
  const r = await canjear(
    almacenPrisma(),
    forma,
    recursoDe(urlPublica(request)),
    new Date(),
  );
  return r.ok ? json(r.valor) : errorOauth(r.error.error, r.error.descripcion);
}

export const OPTIONS = opciones;
