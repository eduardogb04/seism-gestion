/** RFC 8414: los endpoints del servidor de autorización. */

import { json, opciones } from "../../../server/mcp/http.ts";
import { metadatosDeServidor } from "../../../server/mcp/oauth.ts";
import { urlPublica } from "../../../server/mcp/url-publica.ts";

export const dynamic = "force-dynamic";

export const GET = (request: Request): Response =>
  json(metadatosDeServidor(urlPublica(request)));
export const OPTIONS = opciones;
