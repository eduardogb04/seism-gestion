/**
 * Todas las operaciones publicadas, en un solo lugar. Cada módulo exporta su
 * lista (`OPERACIONES_DE_<MODULO>`) y acá se suma con una línea.
 */

import {
  crearGastosBancariosDelMes,
  OPERACIONES_DE_BANCOS,
  verGastosBancariosDelMes,
} from "./bancos.ts";
import { OPERACIONES_DE_CALENDARIO } from "./calendario.ts";
import { OPERACIONES_DE_CATALOGO } from "./catalogo.ts";
import { OPERACIONES_DE_CHEQUES } from "./cheques.ts";
import { OPERACIONES_DE_CONFIGURACION } from "./configuracion.ts";
import { OPERACIONES_DE_CRUCE_ARCA } from "./cruce-arca.ts";
import { OPERACIONES_DE_DATOS } from "./datos.ts";
import { OPERACIONES_DE_DOCUMENTOS } from "./documentos.ts";
import { OPERACIONES_DE_EGRESOS } from "./egresos.ts";
import { OPERACIONES_DE_INICIO } from "./inicio.ts";
import { OPERACIONES_DE_OBLIGACIONES } from "./obligaciones.ts";
import type { Operacion } from "./operacion.ts";
import { verProyeccion } from "./proyeccion.ts";
import { OPERACIONES_DE_REPORTES } from "./reportes.ts";
import { OPERACIONES_DE_SERVICIOS } from "./servicios.ts";
import { OPERACIONES_DE_SUBIDAS } from "./subidas.ts";
import { OPERACIONES_DE_SUELDOS } from "./sueldos.ts";
import { OPERACIONES_DE_USUARIOS } from "./usuarios.ts";

export const OPERACIONES: readonly Operacion[] = [
  ...OPERACIONES_DE_USUARIOS,
  ...OPERACIONES_DE_CALENDARIO,
  ...OPERACIONES_DE_SERVICIOS,
  ...OPERACIONES_DE_CATALOGO,
  ...OPERACIONES_DE_EGRESOS,
  ...OPERACIONES_DE_BANCOS,
  ...OPERACIONES_DE_CHEQUES,
  verGastosBancariosDelMes,
  crearGastosBancariosDelMes,
  ...OPERACIONES_DE_CRUCE_ARCA,
  verProyeccion,
  ...OPERACIONES_DE_OBLIGACIONES,
  ...OPERACIONES_DE_SUELDOS,
  ...OPERACIONES_DE_CONFIGURACION,
  ...OPERACIONES_DE_REPORTES,
  ...OPERACIONES_DE_DOCUMENTOS,
  ...OPERACIONES_DE_INICIO,
  ...OPERACIONES_DE_SUBIDAS,
  ...OPERACIONES_DE_DATOS,
];

export function operacionPorNombre(nombre: string): Operacion | undefined {
  return OPERACIONES.find((op) => op.nombre === nombre);
}
