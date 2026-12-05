"use server";

/**
 * Las acciones de la pantalla de un grupo (F3-09). El `Actor` sale de la
 * sesión y si esa persona puede escribir lo decide el caso de uso. Si pasó,
 * vuelven a la pantalla del grupo; si no, devuelven el estado del formulario
 * con lo escrito y el mensaje, o el error con su código. Agregar uno que ya
 * tiene otro grupo no escribe: vuelve a la pantalla pidiendo la confirmación
 * (`?mover=<cliente>`).
 */

import { redirect } from "next/navigation.js";
import { pantallaDeCodigo } from "../../../casos-uso/sesion/errores.ts";
import * as operaciones from "../../../server/operaciones/catalogo.ts";
import type { EstadoFormulario } from "../../_ui/formulario-abm.tsx";
import { ejecutarDesdePantalla } from "../../_ui/operacion-desde-pantalla.ts";
import { volverEnElLugar } from "../../_ui/volver-en-el-lugar.ts";
import { escritoEn } from "../_abm/escrito.ts";

/** Un campo mal escrito en una acción sin formulario: lo que contestaba el caso de uso, `DOM-0009`. */
const CODIGO_DE_ENTRADA = "DOM-0009";

export async function agregarClienteAlGrupo(
  grupoId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const clienteId = escrito.clienteId ?? "";
  if (clienteId === "") {
    return {
      escrito,
      errores: { clienteId: "Elegí el cliente que querés agregar." },
    };
  }
  const resultado = await ejecutarDesdePantalla(
    operaciones.agregarClienteAlGrupo,
    { grupoId, clienteId },
  );
  if (!resultado.ok) {
    return {
      escrito,
      errores: {},
      error: pantallaDeCodigo(
        resultado.codigo === "ENTRADA" ? CODIGO_DE_ENTRADA : resultado.codigo,
      ),
    };
  }
  if (!resultado.valor.agregado) {
    redirect(`/catalogo/grupos/${grupoId}?mover=${clienteId}`);
  }
  await volverEnElLugar(`/catalogo/grupos/${grupoId}`);
  return { escrito, errores: {}, hecho: true };
}

/** El movimiento, ya confirmado. */
export async function moverClienteAlGrupo(
  grupoId: string,
  clienteId: string,
  _previo: EstadoFormulario,
): Promise<EstadoFormulario> {
  const resultado = await ejecutarDesdePantalla(
    operaciones.moverClienteAlGrupo,
    { grupoId, clienteId },
  );
  if (!resultado.ok) {
    return {
      escrito: {},
      errores: {},
      error: pantallaDeCodigo(
        resultado.codigo === "ENTRADA" ? CODIGO_DE_ENTRADA : resultado.codigo,
      ),
    };
  }
  // Vuelve navegando: la ventana es de un cliente que ya cambió de grupo.
  redirect(`/catalogo/grupos/${grupoId}`);
}

/** El retiro, ya confirmado. */
export async function sacarClienteDelGrupo(
  grupoId: string,
  clienteId: string,
  _previo: EstadoFormulario,
): Promise<EstadoFormulario> {
  const resultado = await ejecutarDesdePantalla(
    operaciones.sacarClienteDelGrupo,
    { grupoId, clienteId },
  );
  if (!resultado.ok) {
    return {
      escrito: {},
      errores: {},
      error: pantallaDeCodigo(
        resultado.codigo === "ENTRADA" ? CODIGO_DE_ENTRADA : resultado.codigo,
      ),
    };
  }
  // Vuelve navegando: la ventana es de un cliente que ya cambió de grupo.
  redirect(`/catalogo/grupos/${grupoId}`);
}
