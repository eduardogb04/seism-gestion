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

/** Cuántas filas entran en un formulario: el índice va de 0 a `MAXIMO_DE_FILAS - 1`. Es el mayor de los topes de las operaciones (las líneas del desglose). */
export const MAXIMO_DE_FILAS = 100;

/** Las retenciones de un cobro admiten menos: el mismo tope que `servicios.cobrar_factura`. */
export const MAXIMO_DE_RETENCIONES = 50;

/** El número de fila de un nombre, solo si está escrito como lo escribe el formulario (`0`, `17`) y entra en el tope; si no, `null`. */
export function indiceDeFila(
  texto: string,
  maximo: number = MAXIMO_DE_FILAS,
): number | null {
  if (!/^(0|[1-9][0-9]*)$/.test(texto)) {
    return null;
  }
  const indice = Number(texto);
  return indice < Math.min(maximo, MAXIMO_DE_FILAS) ? indice : null;
}

/** Si la fila trae algo más que lo que se elige en el selector. */
function tieneTexto(campos: Readonly<Record<string, string>>): boolean {
  return Object.entries(campos).some(
    ([campo, valor]) =>
      campo !== "tipo" && campo !== "concepto" && valor.trim() !== "",
  );
}

/**
 * Las filas escritas bajo `prefijo`, por índice; una fila sin ningún texto no
 * cuenta. `sobran` avisa que vino alguna fila con datos fuera del tope o con un
 * número mal escrito: quien guarda tiene que rechazar el formulario entero, para
 * no registrar algo incompleto.
 */
export function filasEscritas(
  escrito: Escrito,
  prefijo: string,
  maximo: number = MAXIMO_DE_FILAS,
): { readonly filas: readonly FilaEscrita[]; readonly sobran: boolean } {
  const porIndice = new Map<number, Record<string, string>>();
  const inicio = `${prefijo}.`;
  let sobran = false;
  for (const [nombre, valor] of Object.entries(escrito)) {
    if (!nombre.startsWith(inicio)) {
      continue;
    }
    const [indice = "", campo] = nombre.slice(inicio.length).split(".");
    if (campo === undefined) {
      continue;
    }
    const numero = indiceDeFila(indice, maximo);
    if (numero === null) {
      sobran ||= tieneTexto({ [campo]: valor });
      continue;
    }
    // Sin prototipo: el nombre del campo viene de afuera.
    const fila: Record<string, string> =
      porIndice.get(numero) ?? Object.create(null);
    fila[campo] = valor;
    porIndice.set(numero, fila);
  }
  const filas = [...porIndice.entries()]
    .sort(([a], [b]) => a - b)
    .map(([indice, campos]) => ({ indice, campos }))
    .filter(({ campos }) => tieneTexto(campos));
  return { filas, sobran };
}

/**
 * Las filas como la lista que reciben las operaciones: cada una en su número,
 * con solo los `campos` pedidos, y los huecos vacíos para que las que siguen
 * (y sus archivos) no se corran. `null` si hay filas de más.
 */
export function filasEnSuLugar(
  escrito: Escrito,
  prefijo: string,
  campos: readonly string[],
  maximo: number = MAXIMO_DE_FILAS,
): Record<string, string>[] | null {
  const { filas, sobran } = filasEscritas(escrito, prefijo, maximo);
  if (sobran) {
    return null;
  }
  const enSuLugar: Record<string, string>[] = [];
  for (const { indice, campos: escritos } of filas) {
    while (enSuLugar.length < indice) {
      enSuLugar.push({});
    }
    enSuLugar[indice] = Object.fromEntries(
      campos.flatMap((campo) => {
        const valor = escritos[campo];
        return valor === undefined ? [] : [[campo, valor]];
      }),
    );
  }
  return enSuLugar;
}
