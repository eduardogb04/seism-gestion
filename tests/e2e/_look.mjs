// scratch (no commitear): node tests/e2e/_look.mjs <ruta> [selector]
import { chromium } from "@playwright/test";

const [ruta, sel = "body"] = process.argv.slice(2);
const email = process.env.QUIEN ?? "admin@ejemplo.test";
const b = await chromium.launch();
const c = await b.newContext({
  baseURL: "http://127.0.0.1:3310",
  viewport: { width: 1366, height: 800 },
});
const p = await c.newPage();
await p.goto("/ingresar");
await p.getByRole("link", { name: email }).click();
await p.waitForURL(/sesion/);
await p.goto(
  "/" +
    ruta.replace(
      /^.*?(servicios|calendario|catalogo|egresos|configuracion|sueldos)/,
      "$1",
    ),
);
await p.waitForTimeout(500);
console.log(p.url());
console.log(await p.locator(sel).first().ariaSnapshot());
await b.close();
