/**
 * Posición mensual de IVA (B2): débito fiscal (ventas) menos crédito fiscal
 * (compras) es el saldo técnico; menos las retenciones de IVA sufridas y las
 * percepciones de IVA es el saldo de libre disponibilidad; menos el saldo a
 * favor del mes anterior es lo **a pagar o a favor**. Todo en pesos.
 */

import { desplazarMes, mesesEntre } from "./pesos.ts";

export interface EntradaDeIva {
  readonly mes: string;
  readonly debitoFiscal: bigint;
  readonly creditoFiscal: bigint;
  /** El crédito de las facturas del exterior que se computa este mes (B3). */
  readonly creditoImportacion: bigint;
  readonly retencionesIva: bigint;
  readonly percepcionesIva: bigint;
}

export interface PosicionDeIva extends EntradaDeIva {
  readonly saldoTecnico: bigint;
  readonly saldoLibreDisponibilidad: bigint;
  readonly saldoAFavorAnterior: bigint;
  /** Positivo: a pagar. Negativo: saldo a favor para el mes siguiente. */
  readonly resultado: bigint;
}

export function posicionDeIva(
  entrada: EntradaDeIva,
  saldoAFavorAnterior: bigint,
): PosicionDeIva {
  const saldoTecnico =
    entrada.debitoFiscal - entrada.creditoFiscal - entrada.creditoImportacion;
  const saldoLibreDisponibilidad =
    saldoTecnico - entrada.retencionesIva - entrada.percepcionesIva;
  return {
    ...entrada,
    saldoTecnico,
    saldoLibreDisponibilidad,
    saldoAFavorAnterior,
    resultado: saldoLibreDisponibilidad - saldoAFavorAnterior,
  };
}

/**
 * Las posiciones de `desde` a `hasta`: el saldo a favor de cada mes es el
 * resultado del anterior si fue a favor; el de `desde` es `saldoInicial`.
 */
export function encadenarPosiciones(
  entradaDe: (mes: string) => EntradaDeIva,
  desde: string,
  hasta: string,
  saldoInicial: bigint,
): readonly PosicionDeIva[] {
  const posiciones: PosicionDeIva[] = [];
  let saldo = saldoInicial < 0n ? 0n : saldoInicial;
  for (const mes of mesesEntre(desde, hasta)) {
    const posicion = posicionDeIva(entradaDe(mes), saldo);
    posiciones.push(posicion);
    saldo = posicion.resultado < 0n ? -posicion.resultado : 0n;
  }
  return posiciones;
}

export { desplazarMes };
