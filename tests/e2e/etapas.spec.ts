/**
 * El servicio en un panel propio por etapa (F3-06; F6-01, ADR 0048), en un
 * navegador de verdad contra la imagen que se publica. Una operadora (que el
 * administrador da de alta acá mismo) lleva un servicio por Creado → Cotizado →
 * Adjudicado → En ejecución → Finalizado → Cerrado y en cada etapa se comprueba
 * su panel y su acción principal:
 *
 * - la ruta de la etapa (`/servicios/<id>/<etapa>`) y que una etapa futura
 *   redirige a la actual y una recorrida se ve en solo lectura;
 * - en «Adjudicado», la modalidad y una plantilla de hitos; en «En ejecución»,
 *   tildar un hito; en «Finalizado», emitir la factura y cobrarla con orden de
 *   pago, que cierra el servicio;
 * - las salidas negativas (perdido, sin respuesta, cancelado) se ven en solo
 *   lectura, con su cierre.
 *
 * Los detalles de cada panel los cubren los otros specs (cotizaciones, órdenes
 * y facturas, cobros, planificación). Todo inventado.
 */

import { type Browser, expect, test } from "@playwright/test";
import { llenarComprobante, numeroUnico } from "./_arnes/comprobante.ts";
import { opcionDelMenu } from "./_arnes/menu.ts";
import {
  ADMIN,
  altaDeServicio,
  asegurarOperadora,
  cargarCotizacion,
  cargarOrdenDeCompra,
  confirmarEtapa,
  elegirPuntual,
  entrarComo,
  OPERADORA,
  ventana,
} from "./_arnes/servicio.ts";

const TITULO = "Recorrido por etapas de prueba — ejemplo";
/** El número de una orden y el de una factura no se repiten entre las vigentes: cada corrida usa los suyos. */
const ORDEN = `OC-E2E-ETAPAS-${Date.now()}`;
const NUMERO_FACTURA = numeroUnico();
const PLANTILLA = "Plantilla genérica de etapas — ejemplo";

/** Una plantilla de hitos genérica con dos hitos, que el administrador da de alta una sola vez. */
async function asegurarPlantilla(
  browser: Browser,
  baseURL: string | undefined,
): Promise<void> {
  const contexto = await browser.newContext(
    baseURL === undefined ? {} : { baseURL },
  );
  const admin = await contexto.newPage();
  await entrarComo(admin, ADMIN);
  await admin.goto("/catalogo/plantillas-de-hitos");
  if (
    (await admin.getByRole("row", { name: new RegExp(PLANTILLA) }).count()) ===
    0
  ) {
    await admin.getByRole("link", { name: "Nueva plantilla de hitos" }).click();
    const alta = ventana(admin, "Alta de plantilla de hitos");
    await alta.getByLabel("Nombre", { exact: true }).fill(PLANTILLA);
    for (const [lugar, texto] of ["Movilización", "Informe"].entries()) {
      await alta.getByRole("button", { name: "Agregar hito" }).click();
      await alta.getByLabel(`Hito ${lugar + 1}`, { exact: true }).fill(texto);
    }
    await alta.getByRole("button", { name: "Guardar" }).click();
    await expect(ventana(admin, "Alta de plantilla de hitos")).toHaveCount(0);
  }
  await contexto.close();
}

test.beforeEach(async ({ browser, baseURL }) => {
  await asegurarOperadora(browser, baseURL);
  await asegurarPlantilla(browser, baseURL);
});

test("un servicio recorre todas las etapas y cada una tiene su panel", async ({
  page,
}) => {
  test.slow();
  await entrarComo(page, OPERADORA);
  await altaDeServicio(page, TITULO);
  const servicioUrl = page.url().replace(/[/]creado$/, "");
  const estado = page.locator("[data-estado-del-servicio]");

  // 1. Creado: su ruta, su panel y el cliente. Una etapa futura redirige a la actual.
  await expect(estado).toHaveText("Creado");
  await expect(
    page.getByRole("heading", { name: "Preparar la cotización" }),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: "Cliente" })).toContainText(
    "Empresa Ejemplo Uno S.A.",
  );
  await page.goto(`${servicioUrl}/finalizado`);
  await expect(page).toHaveURL(`${servicioUrl}/creado`);

  // 2. Cotizado.
  await cargarCotizacion(page);
  await expect(estado).toHaveText("Cotizado");
  await expect(page).toHaveURL(`${servicioUrl}/cotizado`);
  await expect(
    page.getByRole("heading", { name: "Esperando respuesta del cliente" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Versiones de la cotización" }),
  ).toBeVisible();

  // 3. Adjudicado: modalidad y plantilla de hitos.
  await cargarOrdenDeCompra(page, ORDEN);
  await expect(page).toHaveURL(`${servicioUrl}/adjudicado`);
  await expect(
    page.getByRole("heading", { name: "Planificar el arranque" }),
  ).toBeVisible();
  await page.getByLabel("Plantilla", { exact: true }).selectOption({
    label: PLANTILLA,
  });
  await page.getByRole("button", { name: "Aplicar plantilla" }).click();
  await expect(page.locator("[data-hito]")).toHaveCount(2);
  await elegirPuntual(page);

  // 4. En ejecución: se tilda un hito.
  await confirmarEtapa(page, "Iniciar ejecución");
  await expect(estado).toHaveText("En ejecución");
  await expect(page).toHaveURL(`${servicioUrl}/en-ejecucion`);
  await expect(
    page.getByRole("heading", { name: "En ejecución", level: 2 }),
  ).toBeVisible();
  const movilizacion = page.locator('[data-hito="Movilización"]');
  await movilizacion.getByRole("checkbox").click();
  await page.getByRole("button", { name: "Confirmar" }).click();
  await expect(movilizacion.getByRole("checkbox")).toBeChecked();

  // 5. Finalizado: la factura puntual y su cobro con orden de pago cierran el servicio.
  await confirmarEtapa(page, "Finalizar servicio");
  await expect(estado).toHaveText("Finalizado");
  await expect(page).toHaveURL(`${servicioUrl}/finalizado`);
  await expect(
    page.getByRole("heading", { name: "Cerrar el servicio" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Emitir factura" }).first().click();
  const factura = ventana(page, "Nueva factura");
  await llenarComprobante(factura, NUMERO_FACTURA);
  await factura.getByLabel("Importe sin IVA", { exact: true }).fill("1.000,00");
  await factura.getByLabel("Orden de compra").selectOption({ index: 1 });
  await factura.getByRole("button", { name: "Cargar" }).click();
  await expect(ventana(page, "Nueva factura")).toHaveCount(0);
  await page.getByRole("link", { name: "Registrar cobro" }).first().click();
  const cobro = ventana(page, "Cobrar factura");
  await cobro.getByLabel(/^Importe [(]/).fill("1.210,00");
  await cobro
    .getByLabel("Cuenta", { exact: true })
    .selectOption({ label: "Caja · ARS" });
  await cobro
    .getByLabel("Número de la orden de pago del cliente (opcional)")
    .fill("OP-E2E-ETAPAS");
  await cobro.getByRole("button", { name: "Cobrar" }).click();

  // 6. Cerrado: el resultado, sin nada para renovar; una etapa recorrida se ve en solo lectura.
  await expect(estado).toHaveText("Cerrado");
  await expect(
    page.getByRole("heading", { name: "Servicio cerrado" }),
  ).toBeVisible();
  await expect(page.locator("[data-vencimiento]")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Cotizar renovación" }),
  ).toHaveCount(0);
  await page.goto(`${servicioUrl}/creado`);
  await expect(page.locator("[data-solo-lectura]")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Preparar la cotización" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Cargar cotización" }),
  ).toHaveCount(0);
});

const CIERRES = [
  { estado: "Perdido", cotizado: true, motivo: "Eligió a otro proveedor" },
  { estado: "Sin respuesta", cotizado: true, motivo: "No contestó en un mes" },
  { estado: "Cancelado", cotizado: false, motivo: "El cliente desistió" },
] as const;

for (const { estado, cotizado, motivo } of CIERRES) {
  test(`un servicio «${estado}» se ve en solo lectura, con su cierre y sus cotizaciones`, async ({
    page,
  }) => {
    await entrarComo(page, OPERADORA);
    await altaDeServicio(page, `${TITULO} · ${estado}`);
    if (cotizado) {
      await cargarCotizacion(page);
    }
    await expect(page.locator("[data-estado-del-servicio]")).toHaveText(
      cotizado ? "Cotizado" : "Creado",
    );
    await opcionDelMenu(page, `Pasar a «${estado}»`);
    await ventana(page, `Pasar a «${estado}»`)
      .getByLabel("Nota o motivo")
      .fill(motivo);
    await ventana(page, `Pasar a «${estado}»`)
      .getByRole("button", { name: "Confirmar" })
      .click();

    await expect(page.locator("[data-estado-del-servicio]")).toHaveText(estado);
    await expect(page).toHaveURL(/[/]salida$/);
    const cierreVisible = page.locator("[data-cierre]");
    await expect(cierreVisible).toContainText(motivo);
    await expect(cierreVisible).toContainText(OPERADORA);
    await expect(
      page.getByRole("link", { name: "El cliente volvió" }),
    ).toHaveCount(estado === "Sin respuesta" ? 1 : 0);
    // Las cotizaciones que tuvo.
    if (cotizado) {
      await expect(
        page.getByRole("link", { name: /^cotizacion[.]pdf/ }),
      ).toBeVisible();
    }
    // Sin botones de carga ni de cambio.
    for (const enlace of ["Nueva cotización", "Anular", "Observación"]) {
      await expect(
        page.getByRole("link", { name: enlace, exact: true }),
      ).toHaveCount(0);
    }
    await expect(
      page.getByRole("button", { name: "Más acciones" }),
    ).toHaveCount(0);
  });
}
