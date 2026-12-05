/**
 * Todas las operaciones publicadas, en un solo lugar. Cada módulo exporta su
 * lista (`OPERACIONES_DE_<MODULO>`) y acá se suma con una línea.
 */

import { OPERACIONES_DE_CALENDARIO } from "./calendario.ts";
import type { Operacion } from "./operacion.ts";
import { OPERACIONES_DE_SERVICIOS } from "./servicios.ts";
import { OPERACIONES_DE_USUARIOS } from "./usuarios.ts";

export const OPERACIONES: readonly Operacion[] = [
  ...OPERACIONES_DE_USUARIOS,
  ...OPERACIONES_DE_CALENDARIO,
  ...OPERACIONES_DE_SERVICIOS,
];

export function operacionPorNombre(nombre: string): Operacion | undefined {
  return OPERACIONES.find((op) => op.nombre === nombre);
}
