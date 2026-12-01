/**
 * Cotizar la renovación desde un vencimiento (F4-07), en un navegador de verdad
 * contra la imagen que se publica. Una operadora finaliza un servicio recurrente
 * con un camión y, desde su vencimiento «Renovar contrato», cotiza la renovación:
 *
 * 1. se confirma en una ventana y lleva al servicio nuevo, en «Creado», con
 *    «Renovación de <código>» de título, el camión copiado y el enlace al original;
 * 2. el vencimiento queda «Renovado» con el enlace al servicio nuevo y ya no
 *    ofrece renovarse de nuevo.
 *
 * Desde R11 el camión no genera su propio vencimiento (tiene sus inspecciones).
 * Usa `operador.catalogos@ejemplo.test`, como los otros catálogos. Todo inventado.
 */

import { expect, test } from "@playwright/test";
import {
  asegurarOperadora,
  codigoDelServicio,
  desplegar,
  entrarComo,
  OPERADORA,
  servicioFinalizado,
  ventana,
} from "./_arnes/servicio.ts";

const TITULO = "Renovación de prueba — ejemplo";

test.beforeEach(async ({ browser, baseURL }) => {
  await asegurarOperadora(browser, baseURL);
});

test("desde el vencimiento de un contrato se cotiza la renovación: servicio nuevo en «Creado» con el camión, y el vencimiento queda renovado con su enlace", async ({
  page,
}) => {
  await entrarComo(page, OPERADORA);

  // Un servicio recurrente, con un camión, hasta «Finalizado».
  await servicioFinalizado(page, TITULO, "OC-E2E-RENOV", {
    tipo: "Certificación de camiones",
    recurrente: { desde: "2026-11-01", hasta: "2027-10-31" },
    camion: "ZZ001ZZ",
  });
  const estado = page.locator("[data-estado-del-servicio]");
  const urlOriginal = page.url();
  const codigoOriginal = await codigoDelServicio(page);

  // 1. Se cotiza la renovación del vencimiento del contrato.
  await desplegar(page, "Vencimientos");
  const vencimiento = page.locator('[data-vencimiento="Renovar contrato"]');
  await vencimiento.getByRole("link", { name: "Cotizar renovación" }).click();
  const renovacion = ventana(page, "Cotizar renovación");
  await expect(renovacion).toContainText("Renovar contrato");
  await renovacion.getByRole("button", { name: "Confirmar" }).click();
  await expect(page).toHaveURL(/\/servicios\/[0-9a-f-]{36}\/[a-z-]+$/);
  expect(page.url()).not.toBe(urlOriginal);
  const urlNuevo = page.url();
  await expect(estado).toHaveText("Creado");
  await expect(page.locator("h1")).toContainText(
    `Renovación de ${codigoOriginal}`,
  );
  await expect(page.locator("[data-renueva]")).toHaveText(
    `Renueva ${codigoOriginal}`,
  );
  await expect(
    page.getByRole("region", { name: "Camiones del cliente" }),
  ).toContainText("ZZ001ZZ");

  // 2. El enlace lleva al original, y su vencimiento quedó renovado con el enlace al nuevo.
  await page.locator("[data-renueva]").getByRole("link").click();
  await expect(page).toHaveURL(urlOriginal);
  await desplegar(page, "Vencimientos");
  await expect(vencimiento.locator("td").nth(3)).toContainText("Renovado ·");
  await expect(
    vencimiento.getByRole("link", { name: "Cotizar renovación" }),
  ).toHaveCount(0);
  await vencimiento.locator("td").nth(3).getByRole("link").click();
  await expect(page).toHaveURL(urlNuevo);
});
