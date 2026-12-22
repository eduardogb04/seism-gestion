import type { Escrito } from "../../../casos-uso/abm/definicion.ts";
import { indiceDeFila } from "../../../casos-uso/compartido/filas-escritas.ts";
import type { ArchivoSubido } from "../../../casos-uso/documentos/documentos.ts";

/** Los campos de texto del formulario, tal cual se escribieron. Lo que agrega React (`$ACTION_...`) no es de la persona. */
export function escritoEn(formulario: FormData): Escrito {
  const escrito: Record<string, string> = {};
  for (const [nombre, valor] of formulario) {
    if (typeof valor === "string" && !nombre.startsWith("$ACTION_")) {
      escrito[nombre] = valor;
    }
  }
  return escrito;
}

/** El nombre del campo de archivo de un formulario: el de `FormularioAbm` y el que lee `archivoSubidoEn`. */
export const CAMPO_ARCHIVO = "archivo";

/** Los archivos de las filas repetidas (`<prefijo>.<n>.archivo`), por su número de fila. Los de un número fuera del tope ni se leen. */
export async function archivosPorFila(
  formulario: FormData,
  prefijo: string,
): Promise<Readonly<Record<number, ArchivoSubido>>> {
  const archivos: Record<number, ArchivoSubido> = {};
  for (const nombre of new Set([...formulario.keys()])) {
    const partes = nombre.split(".");
    const indice = indiceDeFila(partes[1] ?? "");
    if (partes[0] !== prefijo || partes[2] !== "archivo" || indice === null) {
      continue;
    }
    const archivo = await archivoSubidoEn(formulario, nombre);
    if (archivo !== null) {
      archivos[indice] = archivo;
    }
  }
  return archivos;
}

const NOMBRES_DE_PARTE_VACIA = ["", "blob", "undefined"];

/** El archivo elegido en el formulario, o `null` si no se eligió ninguno. */
export async function archivoSubidoEn(
  formulario: FormData,
  campo: string = CAMPO_ARCHIVO,
): Promise<ArchivoSubido | null> {
  const subido = formulario.get(campo);
  // Sin archivo elegido el navegador manda una parte vacía, sin nombre; al
  // decodificarla, Next le pone «blob» (16.3) o «undefined» (16.4: arma un
  // `File` con el nombre que busboy no dio). Uno vacío que se eligió trae su nombre.
  return subido instanceof File &&
    !(subido.size === 0 && NOMBRES_DE_PARTE_VACIA.includes(subido.name))
    ? {
        nombre: subido.name,
        bytes: new Uint8Array(await subido.arrayBuffer()),
      }
    : null;
}
