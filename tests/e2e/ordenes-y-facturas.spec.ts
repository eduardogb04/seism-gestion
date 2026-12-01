/**
 * Órdenes de compra y facturas de un servicio (F2-06, ADR 0036), en un
 * navegador de verdad contra la imagen que se publica. Lo recorre una
 * operadora, que el administrador da de alta acá mismo, sobre un servicio que
 * ella lleva a «Adjudicado» con una cotización y una orden de compra:
 *
 * 1. la orden de compra de 1.000,00 sin IVA muestra todo por facturar;
 * 2. elige la modalidad «Por hitos», inicia la ejecución y carga una factura
 *    de 400,00: **ve el IVA y el total calculados antes de guardar** (la
 *    alícuota es una sola, 21 %) y la factura queda en la lista;
 * 3. carga una segunda de 250,00 y el listado suma los totales;
 * 4. el comprobante de una factura muestra su fecha, su orden y su IVA.
 *
 * Usa `operador.catalogos@ejemplo.test`, como los otros catálogos. Todo inventado.
 */

import { expect, test } from "@playwright/test";
import {
  asegurarOperadora,
  confirmarEtapa,
  entrarComo,
  OPERADORA,
  servicioAdjudicado,
  ventana,
} from "./_arnes/servicio.ts";

const TITULO = "Orden de compra y facturas de prueba — ejemplo";
/** El número de una factura no se repite entre las vigentes: cada corrida usa los suyos. */
const NUMERO_BASE = numeroUnico();
const FACTURA_1 = textoDeComprobante(NUMERO_BASE + 1);
const FACTURA_2 = textoDeComprobante(NUMERO_BASE + 2);

test.beforeEach(async ({ browser, baseURL }) => {
  await asegurarOperadora(browser, baseURL);
});

test("una operadora carga una orden de compra y facturas parciales, ve el IVA antes de guardar y el saldo por facturar", async ({
  page,
}) => {
  await entrarComo(page, OPERADORA);
  await servicioAdjudicado(page, TITULO, "OC-E2E-1");

  // 1. La orden de compra: todo por facturar.
  const orden = page.getByRole("region", { name: "Orden de compra" });
  await expect(orden).toContainText("OC-E2E-1");
  await expect(orden).toContainText("12/10/2026");
  await expect(orden).toContainText(/Total ARS.?1[.]000,00/);
  await expect(orden).toContainText(/Facturado ARS.?0,00/);
  await expect(orden).toContainText(/Saldo ARS.?1[.]000,00/);

  // Facturar exige la modalidad de facturación (F3-03).
  await page.getByRole("link", { name: /^Por hitos/ }).click();
  await ventana(page, "Facturación por hitos")
    .getByRole("button", { name: "Elegir por hitos" })
    .click();
  await expect(ventana(page, "Facturación por hitos")).toHaveCount(0);
  await confirmarEtapa(page, "Iniciar ejecución");
  await expect(page.locator("[data-estado-del-servicio]")).toHaveText(
    "En ejecución",
  );

  // 2. La primera factura: el IVA y el total se ven antes de guardar y siguen lo que se escribe.
  await page.getByRole("link", { name: "Emitir factura" }).first().click();
  const primera = ventana(page, "Nueva factura");
  await primera.getByLabel("Importe sin IVA", { exact: true }).fill("400,00");
  await expect(primera.locator("[data-iva]")).toHaveText("ARS 84,00");
  await expect(primera.locator("[data-total-con-iva]")).toHaveText(
    "ARS 484,00",
  );
  await llenarComprobante(primera, NUMERO_BASE + 1);
  await primera.getByLabel("Fecha", { exact: true }).fill("2026-10-13");
  await primera.getByLabel("Vencimiento", { exact: true }).fill("2026-11-13");
  await primera
    .getByLabel("Orden de compra")
    .selectOption({ label: "OC-E2E-1 · ARS 1.000,00" });
  await primera.getByRole("button", { name: "Cargar" }).click();
  await expect(ventana(page, "Nueva factura")).toHaveCount(0);

  const facturas = page.getByRole("region", { name: "Facturas y cobros" });
  const primeraFila = facturas
    .getByRole("listitem")
    .filter({ hasText: FACTURA_1 });
  await expect(primeraFila).toContainText("13/10/2026");
  await expect(primeraFila).toContainText("Vence 13/11/2026");
  await expect(primeraFila).toContainText(/Total con IVA ARS.?484,00/);

  // 3. La segunda, parcial.
  await page.getByRole("link", { name: "Emitir factura" }).first().click();
  const segunda = ventana(page, "Nueva factura");
  await llenarComprobante(segunda, NUMERO_BASE + 2);
  await segunda.getByLabel("Fecha", { exact: true }).fill("2026-10-20");
  await segunda.getByLabel("Vencimiento", { exact: true }).fill("2026-11-20");
  await segunda.getByLabel("Importe sin IVA", { exact: true }).fill("250,00");
  await segunda
    .getByLabel("Orden de compra")
    .selectOption({ label: "OC-E2E-1 · ARS 1.000,00" });
  await segunda.getByRole("button", { name: "Cargar" }).click();
  await expect(ventana(page, "Nueva factura")).toHaveCount(0);
  const segundaFila = facturas
    .getByRole("listitem")
    .filter({ hasText: FACTURA_2 });
  await expect(segundaFila).toContainText(/Total con IVA ARS.?302,50/);
  await expect(facturas).toContainText(/ARS.?786,50/);

  // 4. El resto del comprobante se ve en su pantalla, a la que lleva el número.
  await primeraFila.getByRole("link", { name: FACTURA_1, exact: true }).click();
  await expect(page.getByText("OC-E2E-1").first()).toBeVisible();
  await expect(page.getByText("13/10/2026").first()).toBeVisible();
  await expect(page.getByText(/ARS.?84,00/).first()).toBeVisible();
});

import {
  llenarComprobante,
  numeroUnico,
  textoDeComprobante,
} from "./_arnes/comprobante.ts";
