/**
 * Los últimos errores del navegador (R16), guardados en memoria para que
 * «Reportar un problema» los lleve de contexto. Solo el mensaje y el
 * archivo:línea: nunca datos de formularios. No guarda nada fuera de la pestaña.
 */

export type ErrorGuardado = {
  readonly mensaje: string;
  readonly donde: string;
};

const MAXIMO = 10;
const ultimos: ErrorGuardado[] = [];
let instalado = false;

function agregar(mensaje: string, donde: string): void {
  ultimos.push({ mensaje: mensaje.slice(0, 300), donde: donde.slice(0, 300) });
  if (ultimos.length > MAXIMO) {
    ultimos.shift();
  }
}

/** El archivo sin el dominio ni los parámetros. */
function archivoDe(url: string | undefined): string {
  if (url === undefined || url === "") {
    return "";
  }
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

/** Engancha `error` y `unhandledrejection` una sola vez. */
export function instalarCapturaDeErrores(): void {
  if (instalado) {
    return;
  }
  instalado = true;
  window.addEventListener("error", (evento) => {
    agregar(evento.message, `${archivoDe(evento.filename)}:${evento.lineno}`);
  });
  window.addEventListener("unhandledrejection", (evento) => {
    const razon: unknown = evento.reason;
    agregar(
      razon instanceof Error ? razon.message : String(razon),
      "promesa sin atender",
    );
  });
}

export function erroresRecientes(): readonly ErrorGuardado[] {
  return [...ultimos];
}
