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

/** El id del usuario sobre el que se actúa (revocar, reactivar). */
export function datosDeUsuario(entrada: {
  readonly usuarioId: unknown;
}): Identificador<"Usuario"> {
  return identificadorDesde<"Usuario">(
    leer(esquemaUsuarioId, entrada.usuarioId, "usuarioId"),
  );
}
