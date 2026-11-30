import { test } from "@playwright/test";
import { entrarComo, OPERADORA, servicioAdjudicado, ventana, confirmarEtapa } from "./_arnes/servicio.ts";
const snap = async (loc, etq) => console.log(etq + "\n" + (await loc.ariaSnapshot().catch((e) => "sin " + e.message.slice(0,80))).split("\n").filter((l) => !l.includes("/url")).join("\n"));
test("probe", async ({ page }) => {
  test.setTimeout(90000);
  await entrarComo(page, OPERADORA);
  await servicioAdjudicado(page, "Sonda facturas2 — ejemplo", "OC-SONDA6");
  await page.getByRole("link", { name: /^Por hitos/ }).click();
  await page.getByRole("button", { name: /^Elegir/ }).click();
  await page.waitForTimeout(800);
  await confirmarEtapa(page, "Iniciar ejecución");
  await page.waitForTimeout(800);
  for (const [n, imp] of [["F-1", "400,00"], ["F-2", "700,00"]]) {
    await page.getByRole("link", { name: "Emitir factura" }).first().click();
    const d = ventana(page, "Nueva factura");
    await d.getByLabel("Número").fill(n);
    await d.getByLabel("Importe sin IVA", { exact: true }).fill(imp);
    await d.getByLabel("Orden de compra").selectOption({ index: 1 });
    await snap(d.locator("form"), "FORM"+n);
    await d.getByRole("button", { name: "Cargar" }).click();
    await page.waitForTimeout(1200);
  }
  await snap(page.getByRole("region", { name: "Facturas y cobros" }), "FACTURAS");
  await snap(page.getByRole("region", { name: "Orden de compra" }), "OC");
  await snap(page.locator("main article").first().locator("> article").nth(1), "FACTURADO");
  await page.getByRole("link", { name: "F-1", exact: true }).first().click();
  await page.waitForTimeout(1000);
  console.log(page.url());
  await snap(page.locator("main"), "FACTURA-PAGINA");
});
