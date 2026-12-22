/** Un pedido a `/api/mcp`, de punta a punta: Bearer, usuario, servidor sin estado y log. */

import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { OPERACIONES } from "../operaciones/registro.ts";
import { leerSubida, marcarSubidaUsada } from "../subidas.ts";
import { leerCuerpoConTope, TOPE_DE_CUERPO_MCP } from "../topes-de-cuerpo.ts";
import { almacenPrisma, registrarLlamada } from "./almacen.ts";
import { cuerpoDemasiadoGrande } from "./http.ts";
import { autenticarBearer, bearerDe, recursoDe } from "./oauth.ts";
import {
  crearLimiteDeLlamadas,
  crearServidorMcp,
  ESCRITURAS_POR_MINUTO,
  viaDeCliente,
} from "./servidor.ts";
import { urlPublica } from "./url-publica.ts";

const permitida = crearLimiteDeLlamadas();
const permitidaEscritura = crearLimiteDeLlamadas(ESCRITURAS_POR_MINUTO);

function sinAutorizacion(request: Request): Response {
  const metadatos = `${urlPublica(request)}/.well-known/oauth-protected-resource`;
  return new Response(JSON.stringify({ error: "invalid_token" }), {
    status: 401,
    headers: {
      "Content-Type": "application/json",
      "WWW-Authenticate": `Bearer resource_metadata="${metadatos}"`,
    },
  });
}

export async function atenderMcp(request: Request): Promise<Response> {
  const bearer = bearerDe(request.headers.get("authorization"));
  if (bearer === null) {
    return sinAutorizacion(request);
  }
  const quien = await autenticarBearer(
    almacenPrisma(),
    bearer,
    recursoDe(urlPublica(request)),
    new Date(),
  );
  if (quien === null) {
    return sinAutorizacion(request);
  }
  // Solo el POST lleva cuerpo que el transporte lea; se le pasa ya leído y acotado.
  let pedido = request;
  if (request.method === "POST") {
    const cuerpo = await leerCuerpoConTope(request, TOPE_DE_CUERPO_MCP);
    if (cuerpo === null) {
      return cuerpoDemasiadoGrande();
    }
    pedido = new Request(request.url, {
      method: request.method,
      headers: request.headers,
      body: cuerpo,
      signal: request.signal,
    });
  }
  const transporte = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
  });
  const servidor = crearServidorMcp({
    operaciones: OPERACIONES,
    usuarioId: quien.usuarioId,
    rol: quien.rol,
    via: viaDeCliente(quien.cliente),
    permitida,
    permitidaEscritura,
    subidas: { leer: leerSubida, marcarUsada: marcarSubidaUsada },
    registrar: (llamada) =>
      registrarLlamada({
        usuarioId: quien.usuarioId,
        clienteId: quien.clienteId,
        ...llamada,
      }).catch(() => undefined),
  });
  await servidor.connect(transporte);
  try {
    return await transporte.handleRequest(pedido);
  } finally {
    // La respuesta ya está armada (JSON, sin SSE): se puede cerrar sin cortarla.
    queueMicrotask(() => {
      void servidor.close();
    });
  }
}
