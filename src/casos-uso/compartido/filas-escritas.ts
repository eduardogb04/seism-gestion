/**
 * Las filas repetidas de un formulario (las retenciones de un cobro, las
 * líneas del desglose de un egreso). Cada control se llama
 * `<prefijo>.<n>.<campo>` (`retencion.0.tipo`); acá se las vuelve a juntar.
 */

import type { Escrito } from "../abm/definicion.ts";

export type FilaEscrita = {
  /** El `n` del nombre: para dejar el error al lado de su fila. */
  readonly indice: number;
  readonly campos: Readonly<Record<string, string>>;
};

/** El nombre del control de una fila. */
export function nombreDeFila(
  prefijo: string,
  indice: number,
  campo: string,
): string {
  return `${prefijo}.${indice}.${campo}`;
}

/** Las filas escritas bajo `prefijo`, por índice; una fila sin ningún texto no cuenta. */
export function filasEscritas(
  escrito: Escrito,
  prefijo: string,
): readonly FilaEscrita[] {
  const porIndice = new Map<number, Record<string, string>>();
  const inicio = `${prefijo}.`;
  for (const [nombre, valor] of Object.entries(escrito)) {
    if (!nombre.startsWith(inicio)) {
      continue;
    }
    const [indice, campo] = nombre.slice(inicio.length).split(".");
    const numero = Number(indice);
    if (campo === undefined || !Number.isInteger(numero) || numero < 0) {
      continue;
    }
    const fila = porIndice.get(numero) ?? {};
    fila[campo] = valor;
    porIndice.set(numero, fila);
  }
  return [...porIndice.entries()]
    .sort(([a], [b]) => a - b)
    .map(([indice, campos]) => ({ indice, campos }))
    .filter(({ campos }) =>
      Object.entries(campos).some(
        ([campo, valor]) =>
          campo !== "tipo" && campo !== "concepto" && valor.trim() !== "",
      ),
    );
}
