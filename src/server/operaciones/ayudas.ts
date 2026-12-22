/** Piezas que comparten las operaciones de varios módulos. */

import { z } from "zod";
import type { ErroresPorCampo } from "../../casos-uso/abm/abm.ts";
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import { type Llamador, RechazoPorCampos } from "./operacion.ts";

/** Lo que las pantallas solo de administradores exigen de nuevo: `AUT-0003` si no lo es. */
export function exigirAdministrador({ rol }: Llamador): void {
  if (rol !== "administrador") {
    throw nuevoError(catalogo.AUT_0003, {});
  }
}

/** Un caso de uso que devuelve `{ ok: false, errores }` rechaza la operación por campos. */
export function aceptado<T extends { readonly ok: boolean }>(
  resultado: T,
): Extract<T, { readonly ok: true }> {
  if (!resultado.ok) {
    throw new RechazoPorCampos(
      (resultado as unknown as { readonly errores: ErroresPorCampo }).errores,
    );
  }
  return resultado as Extract<T, { readonly ok: true }>;
}

/** Un mensaje suelto (los módulos que lanzan una clase de error propia) como rechazo del campo `_`. */
export function rechazoDeMensaje(mensaje: string): RechazoPorCampos {
  return new RechazoPorCampos({ _: mensaje });
}

/** El valor en JSON, con los `bigint` como texto. */
export function enJson(valor: unknown): string {
  return JSON.stringify(valor, (_clave, v: unknown) =>
    typeof v === "bigint" ? v.toString() : v,
  );
}

/** JSON plano: `bigint` como texto, fechas ISO, sin clases ni marcas. */
export function jsonPlano(valor: unknown): unknown {
  return JSON.parse(enJson(valor)) as unknown;
}

/** `aaaa-mm`. */
export const ESQUEMA_DE_MES = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Usá el formato aaaa-mm.");

/** Los parámetros del período de una pantalla: `mes`, o `desde` y `hasta` (`aaaa-mm`). */
export const PARAMETROS_DE_PERIODO = {
  mes: ESQUEMA_DE_MES.optional(),
  desde: ESQUEMA_DE_MES.optional(),
  hasta: ESQUEMA_DE_MES.optional(),
};

/** Los parámetros definidos, tal como los lee la página (sin claves vacías). */
export function sinAusentes(
  entrada: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(entrada).filter(
      ([, valor]) => valor !== undefined && valor !== null && valor !== "",
    ),
  );
}
