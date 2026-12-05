/**
 * Lo que llega de los formularios de `/administracion/usuarios` (F0-32, R5):
 * viene de afuera —un POST se puede armar a mano, el `<select>` no es una
 * garantía— y se valida con Zod en el servidor antes de llegar a un caso de
 * uso. Lo que no cumple es `AUT-0008`.
 *
 * El email solo se comprueba que sea texto: su forma, las minúsculas y los
 * espacios los resuelve `darDeAlta` (`AUT-0007`), una sola vez y en un solo
 * lugar. El actor **no** está acá: sale de la sesión (`actorDeSesion`).
 */

import { z } from "zod";
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import {
  type Identificador,
  identificadorDesde,
} from "../../dominio/compartido/identificador.ts";
import type { Rol } from "../../puertos/repositorios/usuarios.ts";
import { ROLES } from "./roles.ts";

/** El largo máximo de un email (RFC 5321): más que eso no es un email. */
const LARGO_MAXIMO_EMAIL = 254;

export const esquemaRol = z.enum(ROLES);
export const esquemaEmail = z.string().max(LARGO_MAXIMO_EMAIL);
/** El nombre que carga el administrador: entre 2 y 80 caracteres, sin espacios de más. */
export const esquemaNombre = z.string().trim().min(2).max(80);
export const esquemaUsuarioId = z.uuid();

function leer<T>(esquema: z.ZodType<T>, valor: unknown, campo: string): T {
  const leido = esquema.safeParse(valor);
  if (!leido.success) {
    throw nuevoError(catalogo.AUT_0008, { campo });
  }
  return leido.data;
}

export function datosDeAlta(entrada: {
  readonly nombre: unknown;
  readonly email: unknown;
  readonly rol: unknown;
}): { readonly nombre: string; readonly email: string; readonly rol: Rol } {
  return {
    nombre: leer(esquemaNombre, entrada.nombre, "nombre"),
    email: leer(esquemaEmail, entrada.email, "email"),
    rol: leer(esquemaRol, entrada.rol, "rol"),
  };
}

/** Lo que se edita de un usuario: su nombre y su rol (el email no se cambia). */
export function datosDeEdicion(entrada: {
  readonly usuarioId: unknown;
  readonly nombre: unknown;
  readonly rol: unknown;
}): {
  readonly usuarioId: Identificador<"Usuario">;
  readonly nombre: string;
  readonly rol: Rol;
} {
  return {
    usuarioId: datosDeUsuario(entrada),
    nombre: leer(esquemaNombre, entrada.nombre, "nombre"),
    rol: leer(esquemaRol, entrada.rol, "rol"),
  };
}

/** El id del usuario sobre el que se actúa (revocar, reactivar). */
export function datosDeUsuario(entrada: {
  readonly usuarioId: unknown;
}): Identificador<"Usuario"> {
  return identificadorDesde<"Usuario">(
    leer(esquemaUsuarioId, entrada.usuarioId, "usuarioId"),
  );
}

export function datosDeCambioDeRol(entrada: {
  readonly usuarioId: unknown;
  readonly rol: unknown;
}): { readonly usuarioId: Identificador<"Usuario">; readonly rol: Rol } {
  return {
    usuarioId: datosDeUsuario(entrada),
    rol: leer(esquemaRol, entrada.rol, "rol"),
  };
}
