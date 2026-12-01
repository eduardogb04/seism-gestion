/**
 * Todo lo de los libros va en **pesos** (B2): lo que está en dólares se convierte
 * con el tipo de cambio que guarda cada comprobante, redondeando al centavo con
 * el único redondeo del dominio.
 */

import { redondearMitadLejosDelCero } from "../compartido/importe.ts";

/** Pesos por dólar de un comprobante, como fracción exacta. */
export interface CambioDeComprobante {
  readonly numerador: bigint;
  readonly denominador: bigint;
}

/**
 * Los centavos en pesos, o `null` si está en dólares y no hay tipo de cambio
 * (el comprobante queda afuera de los totales y se avisa). El signo se conserva:
 * la nota de crédito convierte igual que la factura, con el signo cambiado.
 */
export function aPesos(
  centavos: bigint,
  moneda: string,
  cambio: CambioDeComprobante | null,
): bigint | null {
  if (moneda === "ARS") {
    return centavos;
  }
  if (cambio === null || cambio.denominador <= 0n || cambio.numerador <= 0n) {
    return null;
  }
  return redondearMitadLejosDelCero(
    centavos * cambio.numerador,
    cambio.denominador,
  );
}

/** `aaaa-mm` del día `aaaa-mm-dd`. */
export const mesDelDia = (dia: string): string => dia.slice(0, 7);

/** El mes `desplazamiento` meses después (o antes, si es negativo) de `aaaa-mm`. */
export function desplazarMes(mes: string, desplazamiento: number): string {
  const [anio = 0, numero = 1] = mes.split("-").map(Number);
  const total = anio * 12 + (numero - 1) + desplazamiento;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

/** Los meses de `desde` a `hasta`, ambos incluidos (vacío si `hasta` es anterior). */
export function mesesEntre(desde: string, hasta: string): readonly string[] {
  const meses: string[] = [];
  for (let mes = desde; mes <= hasta; mes = desplazarMes(mes, 1)) {
    meses.push(mes);
  }
  return meses;
}

/** Los dígitos de un CUIT escrito de cualquier forma. */
export const soloDigitos = (texto: string | null): string =>
  (texto ?? "").replace(/\D/g, "");
