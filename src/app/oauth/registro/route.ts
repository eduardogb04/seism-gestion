/** `POST /oauth/registro`: registro dinámico de clientes (RFC 7591). 20 por IP y hora. */

import { almacenPrisma } from "../../../server/mcp/almacen.ts";
import { errorOauth, json, opciones } from "../../../server/mcp/http.ts";
import {
  crearLimiteDeRegistros,
  registrarCliente,
} from "../../../server/mcp/oauth.ts";

export const dynamic = "force-dynamic";

const permitido = crearLimiteDeRegistros();

export async function POST(request: Request): Promise<Response> {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "desconocida";
  if (!permitido(ip, new Date())) {
    return errorOauth(
      "slow_down",
      "Demasiados registros desde esta dirección.",
      429,
    );
  }
  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return errorOauth("invalid_client_metadata", "El cuerpo no es JSON.");
  }
  const r = await registrarCliente(almacenPrisma(), cuerpo, new Date());
  if (!r.ok) {
    return errorOauth(r.error.error, r.error.descripcion);
  }
  return json(
    {
      client_id: r.valor.clientId,
      client_name: r.valor.nombre,
      redirect_uris: r.valor.redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    201,
  );
}

export const OPTIONS = opciones;
