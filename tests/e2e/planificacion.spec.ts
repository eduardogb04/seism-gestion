/**
 * Planificación y ejecución de un servicio (F3-02), en un navegador de verdad
 * contra la imagen que se publica. Lo recorre una operadora, que el
 * administrador da de alta acá mismo, sobre un servicio que ella lleva a
 * «Adjudicado» con una cotización y una orden de compra:
 *
 * 1. carga un hito y un recurso camión del ABM; en «Adjudicado» el hito no se
 *    puede tildar;
 * 2. elige la modalidad e inicia la ejecución sin haber cargado nada más: se puede;
 * 3. tilda el hito y ve la fecha y quién lo tildó.
 *
 * Usa `operador.catalogos@ejemplo.test`, como los otros catálogos. Todo inventado.
 */

import { type Browser, expect, test } from "@playwright/test";
import {
  ADMIN,
  entrarComo,
  OPERADORA,
  servicioAdjudicado,
  ventana,
} from "./_arnes/servicio.ts";
import { asegurarUsuarioOperador } from "./_arnes/usuarios.ts";

const TITULO = "Planificación de prueba — ejemplo";

async function asegurarOperadora(
  browser: Browser,
  baseURL: string | undefined,
): Promise<void> {
  const contexto = await browser.newContext(
    baseURL === undefined ? {} : { baseURL },
  );
  const admin = await contexto.newPage();
  await entrarComo(admin, ADMIN);
  await asegurarUsuarioOperador(admin, OPERADORA);
  await contexto.close();
}

test.beforeEach(async ({ browser, baseURL }) => {
  await asegurarOperadora(browser, baseURL);
});

test("una operadora carga un hito y un camión en «Adjudicado», inicia la ejecución sin nada más y tilda el hito con su fecha", async ({
  page,
}) => {
  await entrarComo(page, OPERADORA);
  await servicioAdjudicado(page, TITULO, "OC-E2E-PLAN");
  const estado = page.locator("[data-estado-del-servicio]");

  // 1. Un hito y un camión. Todavía no se puede tildar.
  await page.getByRole("button", { name: "Agregar hito" }).click();
  await page
    .getByRole("textbox", { name: "Hito" })
    .fill("Entrega del informe de arranque");
  await page.getByRole("button", { name: "Confirmar" }).click();
  const filaDelHito = page.locator(
    '[data-hito="Entrega del informe de arranque"]',
  );
  await expect(filaDelHito.getByRole("checkbox")).toBeDisabled();

  const camiones = page.getByRole("region", { name: "Camiones del cliente" });
  await camiones.getByRole("button", { name: "Agregar camión" }).click();
  await camiones
    .getByLabel("Camión")
    .selectOption({ label: "ZZ001ZZ · ZZ101ZZ" });
  await camiones.getByRole("button", { name: "Confirmar" }).click();
  await expect(camiones).toContainText("ZZ001ZZ");

  // 2. Iniciar la ejecución solo exige la modalidad de facturación, no hitos ni recursos.
  await page.getByRole("link", { name: /^Puntual/ }).click();
  await ventana(page, "Facturación puntual")
    .getByRole("button", { name: "Elegir puntual" })
    .click();
  await expect(ventana(page, "Facturación puntual")).toHaveCount(0);
  await page.getByRole("link", { name: "Iniciar ejecución" }).first().click();
  await ventana(page, "Iniciar ejecución")
    .getByRole("button", { name: "Confirmar" })
    .click();
  await expect(estado).toHaveText("En ejecución");

  // 3. Ahora sí: se tilda, con la fecha y quién.
  await filaDelHito.getByRole("checkbox").click();
  await page.getByRole("button", { name: "Confirmar" }).click();
  await expect(filaDelHito.locator("[data-hito-realizado]")).toHaveText(
    new RegExp(`^[0-9]{2}/[0-9]{2}/[0-9]{4} · ${OPERADORA}$`),
  );
  await expect(filaDelHito.getByRole("checkbox")).toBeChecked();
});
