/**
 * Los pasos que repiten los e2e de servicios: entrar, dar de alta y llevar un
 * servicio de ejemplo hasta la etapa que haga falta, con la pantalla de hoy.
 */

import { expect, type Page } from "@playwright/test";

export const ADMIN = "admin@ejemplo.test";
export const OPERADORA = "operador.catalogos@ejemplo.test";

export async function entrarComo(page: Page, email: string): Promise<void> {
  await page.goto("/ingresar");
  await page.getByRole("link", { name: email }).click();
  await expect(page).toHaveURL(/\/sesion$/);
  await expect(page.locator("[data-email-sesion]")).toHaveText(email);
}

export function ventana(page: Page, titulo: string | RegExp) {
  return page.getByRole("dialog", { name: titulo });
}

/** Da de alta un servicio puntual de ejemplo y deja la pantalla en su panel de «Creado». */
export async function altaDeServicio(
  page: Page,
  titulo: string,
  { fechaPedido = "2026-10-10", sinFactura = false } = {},
): Promise<void> {
  await page.goto("/servicios");
  await page.getByRole("link", { name: "Nuevo servicio" }).click();
  const alta = ventana(page, "Alta de servicio");
  await alta
    .getByLabel("Cliente")
    .selectOption({ label: "Empresa Ejemplo Uno S.A." });
  await alta
    .getByLabel("Tipo de servicio")
    .selectOption({ label: "Logística" });
  await alta.getByLabel("Título").fill(titulo);
  await alta.getByLabel("Responsable").selectOption({ label: ADMIN });
  await alta.getByLabel("Fecha de pedido").fill(fechaPedido);
  if (sinFactura) {
    await alta.getByLabel("Lleva factura").uncheck();
  }
  await alta.getByRole("button", { name: "Guardar" }).click();
  await expect(page).toHaveURL(/\/servicios\/[0-9a-f-]{36}\/creado$/);
}

/** En «Creado»: carga la cotización (con su PDF) y deja el servicio en «Cotizado». */
export async function cargarCotizacion(
  page: Page,
  importe = "1.000,00",
): Promise<void> {
  await page.getByRole("link", { name: "Cargar cotización" }).first().click();
  const cotizacion = ventana(page, "Nueva cotización");
  await cotizacion.getByLabel("Fecha").fill("2026-10-11");
  await cotizacion.getByLabel("Importe", { exact: true }).fill(importe);
  await cotizacion.getByLabel("Documento").setInputFiles({
    name: "cotizacion.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\nCotización de ejemplo\n"),
  });
  await cotizacion.getByRole("button", { name: "Cargar" }).click();
  await expect(ventana(page, "Nueva cotización")).toHaveCount(0);
}

/** En «Cotizado»: carga la orden de compra y deja el servicio en «Adjudicado». */
export async function cargarOrdenDeCompra(
  page: Page,
  numero: string,
  importe = "1.000,00",
): Promise<void> {
  await page
    .getByRole("link", { name: "Cargar orden de compra" })
    .first()
    .click();
  const orden = ventana(page, "Nueva orden de compra");
  await orden.getByLabel("Número").fill(numero);
  await orden.getByLabel("Fecha").fill("2026-10-12");
  await orden.getByLabel("Importe sin IVA", { exact: true }).fill(importe);
  await orden.getByRole("button", { name: "Cargar" }).click();
  await expect(ventana(page, "Nueva orden de compra")).toHaveCount(0);
  await expect(page.locator("[data-estado-del-servicio]")).toHaveText(
    "Adjudicado",
  );
}

/** Alta + cotización + orden de compra: el servicio queda en «Adjudicado». */
export async function servicioAdjudicado(
  page: Page,
  titulo: string,
  numeroDeOrden: string,
): Promise<void> {
  await altaDeServicio(page, titulo);
  await cargarCotizacion(page);
  await cargarOrdenDeCompra(page, numeroDeOrden);
}
