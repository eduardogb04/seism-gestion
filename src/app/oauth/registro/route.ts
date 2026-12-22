/** `POST /oauth/registro`: registro dinámico de clientes (RFC 7591). 20 por IP y hora. */

import { almacenPrisma } from "../../../server/mcp/almacen.ts";
import {
  cuerpoDemasiadoGrande,
  errorOauth,
  json,
  opciones,
} from "../../../server/mcp/http.ts";
import {
  crearLimiteDeRegistros,
  registrarCliente,
} from "../../../server/mcp/oauth.ts";
import {
  leerCuerpoConTope,
  TOPE_DE_CUERPO_CHICO,
} from "../../../server/topes-de-cuerpo.ts";

export const dynamic = "force-dynamic";

const permitido = crearLimiteDeRegistros();
/** Tope total por hora, sin importar la IP: que nadie llene la tabla rotando direcciones. */
const permitidoEnTotal = crearLimiteDeRegistros(300);

export async function POST(request: Request): Promise<Response> {
  // La última dirección la agrega nuestro proxy; las anteriores las puede inventar el cliente.
  const ip =
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "desconocida";
  const ahora = new Date();
  if (!permitidoEnTotal("total", ahora) || !permitido(ip, ahora)) {
    return errorOauth(
      "slow_down",
      "Demasiados registros desde esta dirección.",
      429,
    );
  }
  const bytes = await leerCuerpoConTope(request, TOPE_DE_CUERPO_CHICO);
  if (bytes === null) {
    return cuerpoDemasiadoGrande();
  }
  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(new TextDecoder().decode(bytes));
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
