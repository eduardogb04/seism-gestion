import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const PROHIBIDO = [
  "$queryRawUnsafe",
  "$executeRawUnsafe",
  "eval(",
  "new Function(",
  "dangerouslySetInnerHTML",
];

function archivos(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(carpeta, entrada.name);
    if (entrada.isDirectory()) {
      return ruta
        .replaceAll("\\", "/")
        .endsWith("src/adaptadores/prisma/generado")
        ? []
        : archivos(ruta);
    }
    return /\.(ts|tsx)$/.test(entrada.name) ? [ruta] : [];
  });
}

it("el código no usa SQL crudo sin parámetros, eval ni HTML inyectado", () => {
  const hallazgos = archivos("src").flatMap((ruta) => {
    const contenido = readFileSync(ruta, "utf8");
    return PROHIBIDO.filter((p) => contenido.includes(p)).map(
      (p) => `${ruta}: ${p}`,
    );
  });
  expect(hallazgos).toEqual([]);
});
