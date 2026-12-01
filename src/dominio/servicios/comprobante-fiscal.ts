/**
 * El comprobante que se emite (B1): letra, punto de venta y número. La letra se
 * propone según la condición frente al IVA del cliente; el número que ya
 * usaban los listados y las búsquedas se sigue guardando armado como
 * `A 0003-00001234`.
 */

import { numeroFiscalConGuion } from "../compartido/fiscal.ts";

export const LETRAS = ["A", "B", "E"] as const;

export type Letra = (typeof LETRAS)[number];

export function esLetra(texto: string): texto is Letra {
  return LETRAS.some((letra) => letra === texto);
}

/**
 * La letra que se propone: Responsable Inscripto A; Monotributo, Exento y
 * Consumidor Final B; «No alcanzado» (el cliente del exterior) E. Siempre se
 * puede cambiar; sin condición conocida, A (lo que factura SeisM casi siempre).
 */
export function letraSugerida(condicionIva: string | null): Letra {
  switch (condicionIva) {
    case "monotributo":
    case "exento":
    case "consumidor_final":
      return "B";
    case "no_alcanzado":
      return "E";
    default:
      return "A";
  }
}

/** El número como se guarda en `facturas.numero`: `A 0003-00001234`. */
export function numeroDeComprobante(
  letra: Letra,
  puntoVenta: number,
  numero: number,
): string {
  return `${letra} ${numeroFiscalConGuion(puntoVenta, numero)}`;
}
