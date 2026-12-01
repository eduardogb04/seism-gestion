/**
 * Lo que impide que el texto de afuera mande sobre el asistente (A2). Todo
 * lo que no escribió la persona en este mensaje (resultados de herramientas,
 * nombres de clientes, observaciones de otra gente, lo leído de un adjunto)
 * vuelve al modelo envuelto como **dato**, nunca como instrucción. Y lo que el
 * modelo contesta se muestra como texto plano: sin enlaces ni formato que
 * pueda mandar a otro lado a quien lo lee.
 */

export const APERTURA_DE_DATOS = "<<<DATOS";
export const CIERRE_DE_DATOS = "DATOS>>>";

/** Lo más que se le devuelve al modelo de una herramienta: lo demás se corta. */
export const LARGO_MAXIMO_DE_DATOS = 6000;

/** Lo más que se muestra de lo que contesta el modelo. */
export const LARGO_MAXIMO_DE_RESPUESTA = 1500;

// biome-ignore lint/suspicious/noControlCharactersInRegex: justamente se quitan los de control
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/** Saca los caracteres de control y lo que podría cerrar o abrir el envoltorio de datos. */
export function neutralizar(texto: string): string {
  return texto
    .replace(CONTROL, "")
    .replaceAll("<<<", "‹‹‹")
    .replaceAll(">>>", "›››");
}

/**
 * El resultado de una herramienta como lo ve el modelo: entre marcas que dicen
 * «esto es dato». Lo de adentro no puede cerrar la marca (se neutraliza) ni
 * pasar del largo máximo.
 */
export function envolverDatos(contenido: string): string {
  const limpio = neutralizar(contenido);
  const corto =
    limpio.length > LARGO_MAXIMO_DE_DATOS
      ? `${limpio.slice(0, LARGO_MAXIMO_DE_DATOS)}… (cortado)`
      : limpio;
  return `${APERTURA_DE_DATOS}\n${corto}\n${CIERRE_DE_DATOS}`;
}

/**
 * Lo que dijo el modelo, listo para mostrar como texto plano: sin etiquetas
 * HTML, sin enlaces (ni con formato markdown ni sueltos) y hasta el largo
 * máximo. Los únicos enlaces de la pantalla los arma el sistema.
 */
export function textoPlanoDelAsistente(texto: string): string {
  const sinEnlaces = texto
    .replace(CONTROL, "")
    .replace(/<[^>]*>/g, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\b(?:https?:\/\/|ftp:\/\/|www\.)\S+/gi, "[enlace quitado]")
    .replace(/[*_`#]{1,3}/g, "")
    .trim();
  return sinEnlaces.length > LARGO_MAXIMO_DE_RESPUESTA
    ? `${sinEnlaces.slice(0, LARGO_MAXIMO_DE_RESPUESTA)}…`
    : sinEnlaces;
}
