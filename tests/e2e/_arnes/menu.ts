/** El menú «⋯» (Más acciones) del encabezado de un servicio: abre la opción por su texto. */

import type { Page } from "@playwright/test";

export async function opcionDelMenu(
  page: Page,
  texto: string | RegExp,
): Promise<void> {
  await page.getByRole("button", { name: "Más acciones" }).click();
  await page.getByRole("menuitem", { name: texto }).click();
}
