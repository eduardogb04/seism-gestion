/**
 * Las retenciones que un cliente hace al pagar (B1): por tipo, con jurisdicción
 * si son de Ingresos Brutos. `cobros.retencion_centavos` es **siempre** la suma
 * de sus filas, así lo que calcula saldos (`cobro.ts`) no cambia.
 */

import {
  crearImporte,
  type Importe,
  type Moneda,
} from "../compartido/importe.ts";

export const TIPOS_DE_RETENCION = [
  { valor: "iva", etiqueta: "IVA" },
  { valor: "ganancias", etiqueta: "Ganancias" },
  { valor: "iibb", etiqueta: "Ingresos Brutos" },
  { valor: "suss", etiqueta: "SUSS" },
  { valor: "otra", etiqueta: "Otra" },
] as const;

export type TipoDeRetencion = (typeof TIPOS_DE_RETENCION)[number]["valor"];

export function esTipoDeRetencion(texto: string): texto is TipoDeRetencion {
  return TIPOS_DE_RETENCION.some(({ valor }) => valor === texto);
}

export function nombreDeTipoDeRetencion(valor: string): string {
  return TIPOS_DE_RETENCION.find((t) => t.valor === valor)?.etiqueta ?? valor;
}

/** La jurisdicción solo corresponde a Ingresos Brutos. */
export function llevaJurisdiccion(tipo: TipoDeRetencion): boolean {
  return tipo === "iibb";
}

/**
 * Lo que se guarda en `cobros.retencion_centavos`: la suma de las filas, o
 * `null` si no hay ninguna (el cobro sin retención).
 */
export function sumaDeRetenciones<M extends Moneda>(
  moneda: M,
  retenciones: readonly { readonly importe: Importe<M> }[],
): Importe<M> | null {
  if (retenciones.length === 0) {
    return null;
  }
  return crearImporte(
    retenciones.reduce((suma, { importe }) => suma + importe.centavos, 0n),
    moneda,
  );
}
