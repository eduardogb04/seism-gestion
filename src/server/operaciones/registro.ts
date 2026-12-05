/** Todas las operaciones publicadas, en un solo lugar. */

import {
  borrarRecordatorio,
  crearRecordatorio,
  editarRecordatorio,
  marcarRecordatorioHecho,
  terminarRepeticion,
  verCalendario,
  verRecordatorio,
} from "./calendario.ts";
import type { Operacion } from "./operacion.ts";
import {
  cerrarSesionesDeUsuario,
  darDeAltaUsuario,
  editarUsuario,
  listarUsuarios,
  reactivarUsuario,
  revocarUsuario,
} from "./usuarios.ts";

export const OPERACIONES: readonly Operacion[] = [
  listarUsuarios,
  darDeAltaUsuario,
  editarUsuario,
  revocarUsuario,
  reactivarUsuario,
  cerrarSesionesDeUsuario,
  verCalendario,
  verRecordatorio,
  crearRecordatorio,
  editarRecordatorio,
  marcarRecordatorioHecho,
  terminarRepeticion,
  borrarRecordatorio,
];

export function operacionPorNombre(nombre: string): Operacion | undefined {
  return OPERACIONES.find((op) => op.nombre === nombre);
}
