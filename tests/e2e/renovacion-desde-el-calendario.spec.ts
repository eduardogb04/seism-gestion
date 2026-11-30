/**
 * Cotizar la renovación desde el calendario (F4-08), en un navegador de verdad
 * contra la imagen que se publica. Una operadora finaliza un servicio con un
 * camión, lleva su vencimiento a una fecha fija y desde el calendario de ese mes:
 *
 * 1. lo ve en la agenda y, en el panel de la entrada, «Cotizar renovación»;
 * 2. confirma en una ventana y llega al servicio nuevo, en «Creado»;
 * 3. el vencimiento sigue en el calendario, marcado «Renovado» con el enlace al
 *    servicio nuevo y sin «Cotizar renovación» (F5-03).
 *
 * Usa `operador.catalogos@ejemplo.test`. Todo inventado.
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

const TITULO = "Renovación desde el calendario — ejemplo";

test.beforeEach(async ({ browser, baseURL }) => {
  await asegurarOperadora(browser, baseURL);
});

test("desde el calendario se cotiza la renovación de un vencimiento: lleva al servicio nuevo en «Creado» y el vencimiento queda en el calendario como renovado, con su enlace", async ({
  page,
}) => {
  await entrarComo(page, OPERADORA);

  // Un servicio recurrente con un camión, hasta «Finalizado»: su vencimiento se lleva a una fecha fija.
  await servicioFinalizado(page, TITULO, "OC-E2E-CAL", {
    tipo: "Certificación de camiones",
    recurrente: { desde: "2026-11-01", hasta: "2027-10-31" },
    camion: "ZZ001ZZ",
  });
  const estado = page.locator("[data-estado-del-servicio]");
  const codigoOriginal = await codigoDelServicio(page);
  await desplegar(page, "Vencimientos");
  await page
    .locator('[data-vencimiento="Renovar contrato"]')
    .getByRole("link", { name: "Corregir fecha" })
    .click();
  const correccion = ventana(page, "Corregir la fecha");
  await correccion.getByLabel("Vence el").fill("2040-02-01");
  await correccion.getByRole("button", { name: "Guardar" }).click();
  await expect(ventana(page, "Corregir la fecha")).toHaveCount(0);

  // 1. En la agenda de ese mes, con «Cotizar renovación» en el panel de la entrada.
  await page.goto("/calendario?mes=2040-02&vista=agenda");
  const entrada = page.getByRole("link", {
    name: new RegExp(codigoOriginal),
  });
  await entrada.click();
  await expect(
    ventana(page, "Vencimientos").getByRole("link", {
      name: "Cotizar renovación",
    }),
  ).toBeVisible();

  // 2. Se confirma y lleva al servicio nuevo, en «Creado».
  await ventana(page, "Vencimientos")
    .getByRole("link", { name: "Cotizar renovación" })
    .click();
  const renovacion = ventana(page, "Cotizar renovación");
  await expect(renovacion).toContainText("Renovar contrato");
  await renovacion.getByRole("button", { name: "Confirmar" }).click();
  await expect(page).toHaveURL(/[/]servicios[/][0-9a-f-]{36}[/][a-z-]+$/);
  await expect(estado).toHaveText("Creado");
  await expect(page.locator("h1")).toContainText(
    `Renovación de ${codigoOriginal}`,
  );
  const urlNuevo = page.url();
  const codigoNuevo = await codigoDelServicio(page);

  // 3. Sigue en el calendario, renovado, con el enlace al servicio nuevo.
  await page.goto("/calendario?mes=2040-02&vista=agenda");
  await expect(entrada).toContainText("Renovado");
  await entrada.click();
  const panel = ventana(page, "Vencimientos");
  await expect(
    panel.getByRole("link", { name: "Cotizar renovación" }),
  ).toHaveCount(0);
  await panel.getByRole("link", { name: codigoNuevo, exact: true }).click();
  await expect(page).toHaveURL(urlNuevo);
});
