"use server";

/**
 * La decisión de la persona en la pantalla de consentimiento (O5). Vuelve a
 * validar todo el pedido (los campos ocultos vienen del navegador) y exige
 * sesión web: el código se emite para quien tiene la sesión, nunca para otro.
 */

import { redirect } from "next/navigation.js";
import { almacenPrisma } from "../../../server/mcp/almacen.ts";
import {
  pedidoDe,
  vueltaAlCliente,
} from "../../../server/mcp/consentimiento.ts";
import {
  emitirCodigo,
  recursoDe,
  validarPedido,
} from "../../../server/mcp/oauth.ts";
import { urlPublica } from "../../../server/mcp/url-publica.ts";
import { sesionExigida } from "../../(auth)/sesion-actual.ts";

export async function decidirConexion(formulario: FormData): Promise<void> {
  const sesion = await sesionExigida();
  const almacen = almacenPrisma();
  const valido = await validarPedido(
    almacen,
    pedidoDe({
      get: (clave) => {
        const v = formulario.get(clave);
        return typeof v === "string" ? v : null;
      },
    }),
    recursoDe(urlPublica()),
  );
  if (!valido.ok) {
    redirect("/ingresar/error?codigo=AUT-0002");
  }
  const { redirectUri, state } = valido.valor;
  if (formulario.get("decision") !== "permitir") {
    redirect(vueltaAlCliente(redirectUri, { error: "access_denied" }, state));
  }
  const codigo = await emitirCodigo(
    almacen,
    valido.valor,
    String(sesion.usuario.id),
    new Date(),
  );
  redirect(vueltaAlCliente(redirectUri, { code: codigo }, state));
}
