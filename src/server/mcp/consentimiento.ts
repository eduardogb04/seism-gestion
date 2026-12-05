/** Lo que comparten la pantalla de consentimiento y su acción: leer el pedido y armar la vuelta al cliente. */

import type { PedidoDeAutorizacion } from "./oauth.ts";

type Origen = { get(clave: string): string | null };

export function pedidoDe(origen: Origen): PedidoDeAutorizacion {
  const leer = (clave: string) => {
    const v = origen.get(clave);
    return v === null || v === "" ? null : v;
  };
  return {
    clientId: leer("client_id"),
    redirectUri: leer("redirect_uri"),
    responseType: leer("response_type"),
    codeChallenge: leer("code_challenge"),
    codeChallengeMethod: leer("code_challenge_method"),
    state: leer("state"),
    resource: leer("resource"),
  };
}

/** La URL a la que se devuelve a la persona: con el código, o con el error. */
export function vueltaAlCliente(
  redirectUri: string,
  parametros: Record<string, string>,
  state: string | null,
): string {
  const url = new URL(redirectUri);
  for (const [clave, valor] of Object.entries(parametros)) {
    url.searchParams.set(clave, valor);
  }
  if (state !== null) {
    url.searchParams.set("state", state);
  }
  return url.toString();
}
