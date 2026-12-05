/** RFC 9728: de qué servidor de autorización depende `/api/mcp`. */

import { json, opciones } from "../../../server/mcp/http.ts";
import { metadatosDeRecurso } from "../../../server/mcp/oauth.ts";
import { urlPublica } from "../../../server/mcp/url-publica.ts";

export const dynamic = "force-dynamic";

export const GET = (request: Request): Response =>
  json(metadatosDeRecurso(urlPublica(request)));
export const OPTIONS = opciones;
