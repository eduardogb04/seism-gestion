"use server";

/**
 * Las acciones de escritura de `/configuracion/usuarios` (F0-32, ADR 0028, R14).
 * Cualquiera puede armar el POST a mano, así que cada una pasa por el registro
 * de operaciones (`ejecutarDesdePantalla`):
 *
 * 1. el `Actor` y el rol salen **solo** de la sesión validada: un campo del
 *    formulario nunca dice quién actúa;
 * 2. lo que llega lo valida el esquema de la operación (`AUT-0008`);
 * 3. el caso de uso decide si esa persona puede (`AUT-0003`): ocultar un
 *    botón no protege nada.
 *
 * El alta y la edición vuelven con su estado (lo escrito y el error de cada
 * campo) y la pantalla se refresca en el lugar; revocar y reactivar vuelven
 * a la lista limpia, con `?error=<código>` si el caso de uso las rechazó.
 */

import { redirect } from "next/navigation.js";
import { pantallaDeCodigo } from "../../../casos-uso/sesion/errores.ts";
import * as operaciones from "../../../server/operaciones/usuarios.ts";
import type { EstadoFormulario } from "../../_ui/formulario-abm.tsx";
import {
  ejecutarDesdePantalla,
  soloCamposDe,
} from "../../_ui/operacion-desde-pantalla.ts";
import { volverEnElLugar } from "../../_ui/volver-en-el-lugar.ts";

const LISTA = "/configuracion/usuarios";

const MENSAJE_DE_CAMPO: Readonly<Record<string, string>> = {
  nombre: "Escribí el nombre: entre 2 y 80 caracteres.",
  email: "Escribí el email con el que entra a Google.",
  rol: "Elegí un rol.",
};

function escritoDe(formulario: FormData): Record<string, string> {
  return Object.fromEntries(
    [...formulario.entries()].flatMap(([clave, valor]) =>
      typeof valor === "string" ? [[clave, valor]] : [],
    ),
  );
}

type Salida =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly codigo: string;
      readonly errores?: Readonly<Record<string, string>>;
    };

/** Los mensajes por campo de siempre: el texto de la pantalla manda sobre el genérico. */
function mensajesDeCampo(
  errores: Readonly<Record<string, string>> | undefined,
): Record<string, string> {
  return Object.fromEntries(
    Object.keys(errores ?? {}).map((campo) => [
      campo,
      MENSAJE_DE_CAMPO[campo] ?? "Revisá este dato.",
    ]),
  );
}

async function terminar(
  escrito: Record<string, string>,
  resultado: Salida,
): Promise<EstadoFormulario> {
  if (!resultado.ok) {
    return resultado.codigo === "ENTRADA"
      ? { escrito, errores: mensajesDeCampo(resultado.errores) }
      : { escrito, errores: {}, error: pantallaDeCodigo(resultado.codigo) };
  }
  await volverEnElLugar(LISTA);
  return { escrito, errores: {}, hecho: true };
}

export async function altaDeUsuario(
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoDe(formulario);
  const op = operaciones.darDeAltaUsuario;
  return terminar(
    escrito,
    await ejecutarDesdePantalla(op, soloCamposDe(op.entrada, escrito)),
  );
}

export async function edicionDeUsuario(
  usuarioId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoDe(formulario);
  const op = operaciones.editarUsuario;
  return terminar(
    escrito,
    await ejecutarDesdePantalla(op, {
      ...soloCamposDe(op.entrada, escrito),
      usuarioId,
    }),
  );
}

/** Revocar, reactivar o cerrar sesiones: el rechazo vuelve a la lista con su código. */
function volverALaLista(resultado: Salida): never {
  if (!resultado.ok) {
    // Un id que no es un id: lo mismo que antes, un dato inválido (AUT-0008).
    const codigo =
      resultado.codigo === "ENTRADA" ? "AUT-0008" : resultado.codigo;
    redirect(`${LISTA}?${new URLSearchParams({ error: codigo })}`);
  }
  redirect(LISTA);
}

export async function revocarUsuario(
  usuarioId: string,
  _formulario: FormData,
): Promise<void> {
  volverALaLista(
    await ejecutarDesdePantalla(operaciones.revocarUsuario, { usuarioId }),
  );
}

/** Cierra sus sesiones sin revocarlo: tiene que volver a entrar. */
export async function cerrarSesionesDeUsuario(
  usuarioId: string,
  _formulario: FormData,
): Promise<void> {
  volverALaLista(
    await ejecutarDesdePantalla(operaciones.cerrarSesionesDeUsuario, {
      usuarioId,
    }),
  );
}

export async function reactivarUsuario(
  usuarioId: string,
  _formulario: FormData,
): Promise<void> {
  volverALaLista(
    await ejecutarDesdePantalla(operaciones.reactivarUsuario, { usuarioId }),
  );
}
