import { test } from "@playwright/test";
import { entrarComo, OPERADORA } from "./_arnes/servicio.ts";
const snap = async (loc, etq) => console.log(etq + "\n" + (await loc.ariaSnapshot().catch((e) => "sin " + e.message.slice(0,80))).split("\n").filter((l) => !l.includes("/url")).join("\n"));
test("probe", async ({ page }) => {
  await entrarComo(page, OPERADORA);
  const base = "/servicios/d4708733-c22e-4fca-940c-4bfba0102914/adjudicado";
  await page.goto(base);
  await page.getByRole("link", { name: /^Puntual/ }).click();
  await page.getByRole("button", { name: "Elegir puntual" }).click();
  await page.waitForTimeout(800);
  await page.getByRole("link", { name: "Iniciar ejecución" }).first().click();
  await snap(page.getByRole("dialog"), "INICIAR");
  await page.getByRole("button", { name: "Confirmar" }).click();
  await page.waitForTimeout(1200);
  console.log(page.url());
  await snap(page.locator("main"), "EJEC");
});
