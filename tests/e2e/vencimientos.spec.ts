/**
 * Los vencimientos de un servicio (F4-02), en un navegador de verdad contra la
 * imagen que se publica. Lo recorre una operadora, que el administrador da de
 * alta acá mismo, sobre un servicio recurrente de un tipo con plazo:
 *
 * 1. en «En ejecución» se ve «Renovar contrato», sin nada para cargar ni
 *    corregir, y cambiar la vigencia lo mueve;
 * 2. al finalizarlo aparece también el vencimiento del servicio, y se pueden
 *    corregir y descartar;
 * 3. corrige la fecha de uno: queda de origen «Manual» con la fecha nueva;
 * 4. descarta el otro con su motivo: queda «Descartado · motivo» y ya no se
 *    corrige ni se descarta.
 *
 * Desde R11 los camiones del cliente no generan vencimientos de trabajo (sus
 * inspecciones tienen sus propios relojes): eso lo cubren los tests de dominio.
 * Usa `operador.catalogos@ejemplo.test`, como los otros catálogos. Todo inventado.
 */

import { expect, test } from "@playwright/test";
import { opcionDelMenu } from "./_arnes/menu.ts";
import {
  asegurarOperadora,
  confirmarEtapa,
  elegirPuntual,
  entrarComo,
  OPERADORA,
  servicioAdjudicado,
  ventana,
} from "./_arnes/servicio.ts";

const TITULO = "Contrato recurrente de prueba — ejemplo";

test.beforeEach(async ({ browser, baseURL }) => {
  await asegurarOperadora(browser, baseURL);
});

test("un servicio recurrente muestra «Renovar contrato», lo mueve al cambiar la vigencia y, al finalizar, se corrige y se descarta", async ({
  page,
}) => {
  await entrarComo(page, OPERADORA);
  const renovar = page.locator('[data-vencimiento="Renovar contrato"]');
  const delServicio = page.locator(`[data-vencimiento="Servicio ${TITULO}"]`);

  await servicioAdjudicado(page, TITULO, "OC-E2E-CONTRATO", {
    tipo: "Certificación de camiones",
    recurrente: { desde: "2026-11-01", hasta: "2027-10-31" },
  });
  const estado = page.locator("[data-estado-del-servicio]");
  await elegirPuntual(page);
  await confirmarEtapa(page, "Iniciar ejecución");
  await expect(estado).toHaveText("En ejecución");

  // 1. En «En ejecución» se ve, sin nada para cargar ni corregir.
  await expect(renovar.locator("td").nth(0)).toHaveText("31/10/2027");
  await expect(renovar.locator("td").nth(2)).toHaveText("Calculado");
  await expect(renovar.locator("td").nth(3)).toHaveText("Pendiente");
  await expect(
    page.getByRole("link", { name: "Nuevo vencimiento" }),
  ).toHaveCount(0);
  await expect(
    renovar.getByRole("link", { name: "Corregir fecha" }),
  ).toHaveCount(0);

  // Cambiar la vigencia lo mueve.
  await opcionDelMenu(page, "Editar");
  const edicion = ventana(page, "Edición de servicio");
  await edicion.getByLabel("Vigencia hasta").fill("2028-04-30");
  await edicion.getByRole("button", { name: "Guardar" }).click();
  await expect(ventana(page, "Edición de servicio")).toHaveCount(0);
  await expect(renovar).toHaveCount(1);
  await expect(renovar.locator("td").nth(0)).toHaveText("30/04/2028");

  // 2. Al finalizar, el vencimiento del servicio también se corrige y se descarta.
  await confirmarEtapa(page, "Finalizar servicio");
  await expect(estado).toHaveText("Finalizado");
  await expect(page.locator("[data-vencimiento]")).toHaveCount(2);

  // La sección viene plegada en «Finalizado».
  await page
    .getByRole("region", { name: "Vencimientos" })
    .getByRole("button", { name: "Vencimientos" })
    .click();

  // 3. Se corrige la fecha de uno: queda a mano.
  await renovar.getByRole("link", { name: "Corregir fecha" }).click();
  const correccion = ventana(page, "Corregir la fecha");
  await correccion.getByLabel("Vence el").fill("2040-02-01");
  await correccion.getByRole("button", { name: "Guardar" }).click();
  await expect(ventana(page, "Corregir la fecha")).toHaveCount(0);
  await expect(renovar.locator("td").nth(0)).toHaveText("01/02/2040");
  await expect(renovar.locator("td").nth(2)).toHaveText("Manual");

  // 4. Se descarta el otro, con su motivo.
  await delServicio.getByRole("link", { name: "Descartar" }).click();
  const descarte = ventana(page, "Descartar el vencimiento");
  await descarte.getByLabel("Motivo").fill("El cliente no lo renueva");
  await descarte.getByRole("button", { name: "Descartar" }).click();
  await expect(ventana(page, "Descartar el vencimiento")).toHaveCount(0);
  await expect(delServicio.locator("td").nth(3)).toHaveText(
    "Descartado · El cliente no lo renueva",
  );
  await expect(
    delServicio.getByRole("link", { name: "Corregir fecha" }),
  ).toHaveCount(0);
  await expect(
    delServicio.getByRole("link", { name: "Descartar" }),
  ).toHaveCount(0);
});
