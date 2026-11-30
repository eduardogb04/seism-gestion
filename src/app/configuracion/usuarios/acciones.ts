"use server";

/**
 * Las acciones de escritura de `/configuracion/usuarios` (F0-32, ADR 0028, R14).
 * Cualquiera puede armar el POST a mano, así que cada una:
 *
 * 1. toma el `Actor` **solo** de la sesión validada (`conActorDeSesion`): un
 *    campo del formulario nunca dice quién actúa;
 * 2. valida con Zod lo que llega (`formularios.ts`, `AUT-0008`);
 * 3. deja que el caso de uso decida si esa persona puede (`AUT-0003`): ocultar
 *    un botón no protege nada.
 *
 * El alta y la edición vuelven con su estado (lo escrito y el error de cada
 * campo) y la pantalla se refresca en el lugar; revocar y reactivar vuelven
 * a la lista limpia, con `?error=<código>` si el caso de uso las rechazó.
 */

import { redirect } from "next/navigation.js";
import {
  codigoDeError,
  pantallaDeCodigo,
} from "../../../casos-uso/sesion/errores.ts";
import {
  datosDeAlta,
  datosDeEdicion,
  datosDeUsuario,
} from "../../../casos-uso/usuarios/formularios.ts";
import type { Actor } from "../../../dominio/compartido/actor.ts";
import { armado } from "../../../infraestructura/arranque/armado.ts";
import type { EstadoFormulario } from "../../_ui/formulario-abm.tsx";
import { volverEnElLugar } from "../../_ui/volver-en-el-lugar.ts";
import { conActorDeSesion } from "../../(auth)/sesion-actual.ts";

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

/** El campo que la validación rechazó, para mostrar el mensaje a su lado. */
function campoRechazado(error: unknown): string | null {
  if (codigoDeError(error) !== "AUT-0008") {
    return null;
  }
  const campo = (error as { detalles?: { campo?: unknown } }).detalles?.campo;
  return typeof campo === "string" ? campo : null;
}

async function escribir(
  formulario: FormData,
  validar: () => (actor: Actor) => Promise<unknown>,
): Promise<EstadoFormulario> {
  const escrito = escritoDe(formulario);
  let trabajo: (actor: Actor) => Promise<unknown>;
  try {
    trabajo = validar();
  } catch (error) {
    const campo = campoRechazado(error);
    if (campo === null) {
      throw error;
    }
    return {
      escrito,
      errores: { [campo]: MENSAJE_DE_CAMPO[campo] ?? "Revisá este dato." },
    };
  }
  const resultado = await conActorDeSesion(trabajo);
  if (!resultado.ok) {
    return { escrito, errores: {}, error: pantallaDeCodigo(resultado.codigo) };
  }
  await volverEnElLugar(LISTA);
  return { escrito, errores: {}, hecho: true };
}

export async function altaDeUsuario(
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return escribir(formulario, () => {
    const datos = datosDeAlta({
      nombre: formulario.get("nombre"),
      email: formulario.get("email"),
      rol: formulario.get("rol"),
    });
    return (actor) => armado().usuarios.darDeAlta(actor, datos);
  });
}

export async function edicionDeUsuario(
  usuarioId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return escribir(formulario, () => {
    const {
      usuarioId: id,
      nombre,
      rol,
    } = datosDeEdicion({
      usuarioId,
      nombre: formulario.get("nombre"),
      rol: formulario.get("rol"),
    });
    return (actor) => armado().usuarios.editar(actor, id, { nombre, rol });
  });
}

/** Revocar o reactivar: confirmadas en el lugar; el rechazo vuelve a la lista con su código. */
async function cambiarEstado(
  usuarioId: string,
  trabajo: (
    actor: Actor,
    id: ReturnType<typeof datosDeUsuario>,
  ) => Promise<unknown>,
): Promise<void> {
  const id = datosDeUsuario({ usuarioId });
  const resultado = await conActorDeSesion((actor) => trabajo(actor, id));
  if (!resultado.ok) {
    redirect(`${LISTA}?${new URLSearchParams({ error: resultado.codigo })}`);
  }
  redirect(LISTA);
}

export async function revocarUsuario(
  usuarioId: string,
  _formulario: FormData,
): Promise<void> {
  return cambiarEstado(usuarioId, (actor, id) =>
    armado().usuarios.revocar(actor, id),
  );
}

/** Cierra sus sesiones sin revocarlo: tiene que volver a entrar. */
export async function cerrarSesionesDeUsuario(
  usuarioId: string,
  _formulario: FormData,
): Promise<void> {
  return cambiarEstado(usuarioId, (actor, id) =>
    armado().usuarios.cerrarSesiones(actor, id),
  );
}

export async function reactivarUsuario(
  usuarioId: string,
  _formulario: FormData,
): Promise<void> {
  return cambiarEstado(usuarioId, (actor, id) =>
    armado().usuarios.reactivar(actor, id),
  );
}
