/**
 * El comprobante de una factura (B1): letra, punto de venta y número en lugar
 * de un «Número» libre. El número se guarda armado (`A 0001-00001234`); los
 * tests lo buscan en pantalla con ese texto.
 */

import type { Locator } from "@playwright/test";

/** Un número que no se repite entre corridas (hasta 8 dígitos). */
export function numeroUnico(desplazamiento = 0): number {
  return (Date.now() % 90_000_000) + 1_000_000 + desplazamiento;
}

/** Cómo se ve en pantalla la factura A, punto de venta 1, de ese número. */
export function textoDeComprobante(numero: number): string {
  return `A 0001-${String(numero).padStart(8, "0")}`;
}

/** Completa letra A, punto de venta 1 y el número en la ventana «Nueva factura». */
export async function llenarComprobante(
  ventana: Locator,
  numero: number,
): Promise<void> {
  await ventana.getByLabel("Letra").selectOption("A");
  await ventana.getByLabel("Punto de venta").fill("1");
  await ventana.getByLabel("Número", { exact: true }).fill(String(numero));
}
