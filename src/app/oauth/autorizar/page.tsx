/**
 * `GET /oauth/autorizar` (O5): la pantalla de consentimiento del conector de IA.
 * Exige sesión web; sin ella manda a entrar y vuelve acá. Muestra a qué cliente
 * y con qué usuario se conecta, y el «Permitir» emite el código de un solo uso.
 */

import { redirect } from "next/navigation.js";
import { connection } from "next/server.js";
import { almacenPrisma } from "../../../server/mcp/almacen.ts";
import {
  pedidoDe,
  vueltaAlCliente,
} from "../../../server/mcp/consentimiento.ts";
import { recursoDe, validarPedido } from "../../../server/mcp/oauth.ts";
import { urlPublica } from "../../../server/mcp/url-publica.ts";
import { Boton } from "../../_ui/boton.tsx";
import { PantallaDeIngreso } from "../../(auth)/ingresar/pantalla-de-ingreso.tsx";
import { sesionActual } from "../../(auth)/sesion-de-cookie.ts";
import { decidirConexion } from "./acciones.ts";

type Props = {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function Autorizar({ searchParams }: Props) {
  await connection();
  const parametros = await searchParams;
  const consulta = new URLSearchParams();
  for (const [clave, valor] of Object.entries(parametros)) {
    if (typeof valor === "string") {
      consulta.set(clave, valor);
    }
  }
  const sesion = await sesionActual();
  if (sesion === null) {
    const aca = `/oauth/autorizar?${consulta}`;
    redirect(`/ingresar/iniciar?${new URLSearchParams({ volver: aca })}`);
  }
  const valido = await validarPedido(
    almacenPrisma(),
    pedidoDe(consulta),
    recursoDe(urlPublica()),
  );
  if (!valido.ok) {
    if (valido.aCliente && valido.redirectUri !== null) {
      redirect(
        vueltaAlCliente(
          valido.redirectUri,
          {
            error: valido.error.error,
            error_description: valido.error.descripcion,
          },
          valido.state,
        ),
      );
    }
    return (
      <PantallaDeIngreso
        titulo="No se pudo conectar"
        bajada={`El pedido de la aplicación de IA no es válido: ${valido.error.descripcion}`}
      >
        <a href="/" className="text-acento">
          Volver al sistema
        </a>
      </PantallaDeIngreso>
    );
  }
  const { cliente, redirectUri } = valido.valor;
  // El nombre lo elige quien registra el cliente: lo que no se puede inventar es a dónde vuelve.
  const destino = new URL(redirectUri).host;
  return (
    <PantallaDeIngreso
      titulo="Conectar una IA"
      bajada={`«${cliente.nombre}» quiere acceder a SeisM Gestión como ${sesion.usuario.email}. Va a poder hacer lo mismo que vos en el sistema, con tus permisos. Al permitir, vuelve a ${destino}: si no reconocés esa dirección, cancelá.`}
      pie="Podés desconectarla cuando quieras desde Configuración, en Mis conexiones de IA."
    >
      <form action={decidirConexion} className="flex flex-col gap-3">
        {[
          "client_id",
          "redirect_uri",
          "response_type",
          "code_challenge",
          "code_challenge_method",
          "state",
          "resource",
        ].map((clave) =>
          consulta.has(clave) ? (
            <input
              key={clave}
              type="hidden"
              name={clave}
              value={consulta.get(clave) ?? ""}
            />
          ) : null,
        )}
        <Boton
          variante="primario"
          type="submit"
          name="decision"
          value="permitir"
        >
          Permitir
        </Boton>
        <Boton
          variante="secundario"
          type="submit"
          name="decision"
          value="cancelar"
        >
          Cancelar
        </Boton>
      </form>
    </PantallaDeIngreso>
  );
}
