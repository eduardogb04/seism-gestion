import { test } from "@playwright/test";
import { entrarComo, OPERADORA, servicioAdjudicado, elegirPuntual, confirmarEtapa } from "./_arnes/servicio.ts";
const snap = async (loc, etq) => console.log(etq + "\n" + (await loc.ariaSnapshot().catch((e) => "sin " + e.message.slice(0,80))).split("\n").filter((l) => !l.includes("/url")).join("\n"));
test("probe", async ({ page }) => {
  test.setTimeout(90000);
  await entrarComo(page, OPERADORA);
  await servicioAdjudicado(page, "Sonda recurrente — ejemplo", "OC-SONDA3", { tipo: "Certificación de camiones", recurrente: { desde: "2026-11-01", hasta: "2027-10-31" } });
  await elegirPuntual(page);
  await confirmarEtapa(page, "Iniciar ejecución");
  await page.waitForTimeout(800);
  await snap(page.getByRole("region", { name: "Vencimientos" }), "EJEC");
  await confirmarEtapa(page, "Finalizar servicio");
  await page.waitForTimeout(1500);
  await page.getByRole("region", { name: "Vencimientos" }).getByRole("button", { name: "Vencimientos" }).click();
  await snap(page.getByRole("region", { name: "Vencimientos" }), "FIN");
  await page.getByRole("button", { name: "Más acciones" }).click();
  await snap(page.getByRole("menu"), "MENU");
});
