import { test } from "@playwright/test";
import { entrarComo, OPERADORA, altaDeServicio, cargarCotizacion } from "./_arnes/servicio.ts";
const snap = async (loc, etq) => console.log(etq + "\n" + (await loc.ariaSnapshot().catch((e) => "sin " + e.message.slice(0,80))).split("\n").filter((l) => !l.includes("/url")).join("\n"));
test("probe", async ({ page }) => {
  test.setTimeout(90000);
  await entrarComo(page, OPERADORA);
  await altaDeServicio(page, "Sonda cotiz — ejemplo");
  await cargarCotizacion(page);
  await page.waitForTimeout(800);
  await snap(page.locator("main article").first(), "COTIZADO");
  await page.getByRole("link", { name: "Nueva versión" }).first().click();
  await snap(page.getByRole("dialog"), "NUEVA");
});
