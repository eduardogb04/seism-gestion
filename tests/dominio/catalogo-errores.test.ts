/**
 * Un código de error no se borra, no se reutiliza ni cambia de tipo (ADR 0020):
 * hay registros viejos que lo nombran. La lista versionada solo crece; los
 * textos se pueden mejorar sin tocarla.
 *
 * Código nuevo: `npx vitest run --project dominio catalogo-errores -u`.
 */

import { expect, test } from "vitest";
import { catalogo } from "../../src/dominio/compartido/errores/catalogo.ts";

test("los códigos de error publicados siguen existiendo, con su tipo", async () => {
  const lista = Object.values(catalogo)
    .map(({ codigo, tipo }) => `${codigo} ${tipo}`)
    .sort()
    .join("\n");
  await expect(`${lista}\n`).toMatchFileSnapshot("./codigos-de-error.txt");
});
