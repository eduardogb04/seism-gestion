/**
 * Los pasos que repiten los e2e de servicios: entrar, dar de alta y llevar un
 * servicio de ejemplo hasta la etapa que haga falta, con la pantalla de hoy.
 */

import { type Browser, expect, type Page } from "@playwright/test";
import { asegurarUsuarioOperador } from "./usuarios.ts";

export const ADMIN = "admin@ejemplo.test";
export const OPERADORA = "operador.catalogos@ejemplo.test";

export async function entrarComo(page: Page, email: string): Promise<void> {
  await page.goto("/ingresar");
  await page.getByRole("link", { name: email }).click();
  await expect(page).toHaveURL(/\/sesion$/);
  await expect(page.locator("[data-email-sesion]")).toHaveText(email);
}

export function ventana(page: Page, titulo: string | RegExp) {
  return page.getByRole("dialog", { name: titulo });
}

/** Da de alta un servicio puntual de ejemplo y deja la pantalla en su panel de «Creado». */
export async function altaDeServicio(
  page: Page,
  titulo: string,
  {
    fechaPedido = "2026-10-10",
    sinFactura = false,
    tipo = "Logística",
    recurrente,
  }: {
    fechaPedido?: string;
    sinFactura?: boolean;
    tipo?: string;
    recurrente?: { desde: string; hasta: string };
  } = {},
): Promise<void> {
  await page.goto("/servicios");
  await page.getByRole("link", { name: "Nuevo servicio" }).click();
  const alta = ventana(page, "Alta de servicio");
  await alta
    .getByLabel("Cliente")
    .selectOption({ label: "Empresa Ejemplo Uno S.A." });
  await alta.getByLabel("Tipo de servicio").selectOption({ label: tipo });
  await alta.getByLabel("Título").fill(titulo);
  if (recurrente !== undefined) {
    await alta.getByLabel("Contratación").selectOption("recurrente");
    await alta.getByLabel("Vigencia desde").fill(recurrente.desde);
    await alta.getByLabel("Vigencia hasta").fill(recurrente.hasta);
  }
  await alta.getByLabel("Responsable").selectOption({ label: ADMIN });
  await alta.getByLabel("Fecha de pedido").fill(fechaPedido);
  if (sinFactura) {
    await alta.getByLabel("Lleva factura").uncheck();
  }
  await alta.getByRole("button", { name: "Guardar" }).click();
  await expect(page).toHaveURL(/\/servicios\/[0-9a-f-]{36}\/creado$/);
}

/** En «Creado»: carga la cotización (con su PDF) y deja el servicio en «Cotizado». */
export async function cargarCotizacion(
  page: Page,
  importe = "1.000,00",
): Promise<void> {
  await page.getByRole("link", { name: "Cargar cotización" }).first().click();
  const cotizacion = ventana(page, "Nueva cotización");
  await cotizacion.getByLabel("Fecha").fill("2026-10-11");
  await cotizacion.getByLabel("Importe", { exact: true }).fill(importe);
  await cotizacion.getByLabel("Documento").setInputFiles({
    name: "cotizacion.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\nCotización de ejemplo\n"),
  });
  await cotizacion.getByRole("button", { name: "Cargar" }).click();
  await expect(ventana(page, "Nueva cotización")).toHaveCount(0);
}

/** En «Cotizado»: carga la orden de compra y deja el servicio en «Adjudicado». */
export async function cargarOrdenDeCompra(
  page: Page,
  numero: string,
  importe = "1.000,00",
): Promise<void> {
  await page
    .getByRole("link", { name: "Cargar orden de compra" })
    .first()
    .click();
  const orden = ventana(page, "Nueva orden de compra");
  await orden.getByLabel("Número").fill(numero);
  await orden.getByLabel("Fecha").fill("2026-10-12");
  await orden.getByLabel("Importe sin IVA", { exact: true }).fill(importe);
  await orden.getByRole("button", { name: "Cargar" }).click();
  await expect(ventana(page, "Nueva orden de compra")).toHaveCount(0);
  await expect(page.locator("[data-estado-del-servicio]")).toHaveText(
    "Adjudicado",
  );
}

/** Alta + cotización + orden de compra: el servicio queda en «Adjudicado». */
export async function servicioAdjudicado(
  page: Page,
  titulo: string,
  numeroDeOrden: string,
  opciones: Parameters<typeof altaDeServicio>[2] = {},
): Promise<void> {
  await altaDeServicio(page, titulo, opciones);
  await cargarCotizacion(page);
  await cargarOrdenDeCompra(page, numeroDeOrden);
}

/** En «Adjudicado»: elige la modalidad de facturación puntual. */
export async function elegirPuntual(page: Page): Promise<void> {
  await page.getByRole("link", { name: /^Puntual/ }).click();
  await ventana(page, "Facturación puntual")
    .getByRole("button", { name: "Elegir puntual" })
    .click();
  await expect(ventana(page, "Facturación puntual")).toHaveCount(0);
}

/** Pasa a otra etapa con el botón de la acción principal y su confirmación. */
export async function confirmarEtapa(page: Page, boton: string): Promise<void> {
  await page.getByRole("link", { name: boton, exact: true }).first().click();
  await ventana(page, boton).getByRole("button", { name: "Confirmar" }).click();
}

/** Asigna un camión del cliente al servicio (sección «Camiones del cliente»). */
export async function agregarCamion(
  page: Page,
  patente: string,
): Promise<void> {
  const camiones = page.getByRole("region", { name: "Camiones del cliente" });
  await camiones.getByRole("button", { name: "Agregar camión" }).click();
  const selector = camiones.locator("select[name=camionId]");
  const valor = await selector
    .locator("option", { hasText: patente })
    .first()
    .getAttribute("value");
  await selector.selectOption(valor ?? "");
  await camiones.getByRole("button", { name: "Confirmar" }).click();
  await expect(camiones).toContainText(patente);
}

/** Un contexto aparte donde la administradora da de alta a la operadora de los e2e, si falta. */
let operadoraLista = false;

export async function asegurarOperadora(
  browser: Browser,
  baseURL: string | undefined,
): Promise<void> {
  // El worker es uno solo: una vez dada de alta, no hace falta volver a entrar.
  if (operadoraLista) {
    return;
  }
  const contexto = await browser.newContext(
    baseURL === undefined ? {} : { baseURL },
  );
  const admin = await contexto.newPage();
  await entrarComo(admin, ADMIN);
  await asegurarUsuarioOperador(admin, OPERADORA);
  await contexto.close();
  operadoraLista = true;
}

/** El código del servicio abierto (SRV-AAAA-NNN), del renglón de arriba del encabezado. */
export async function codigoDelServicio(page: Page): Promise<string> {
  const texto = await page
    .getByText(/^SRV-[0-9]{4}-[0-9]{3}/)
    .first()
    .innerText();
  return texto.match(/SRV-[0-9]{4}-[0-9]{3}/)?.[0] ?? texto;
}

/** Despliega una sección plegada del panel (los paneles de «Finalizado» las traen cerradas). */
export async function desplegar(page: Page, seccion: string): Promise<void> {
  const region = page.getByRole("region", { name: seccion, exact: true });
  const boton = region.getByRole("button", { name: seccion, exact: true });
  if ((await boton.getAttribute("aria-expanded")) === "false") {
    await boton.click();
  }
}

/**
 * Alta + cotización + orden de compra + (camión) + modalidad puntual +
 * ejecución + finalización: el servicio queda en «Finalizado».
 */
export async function servicioFinalizado(
  page: Page,
  titulo: string,
  numeroDeOrden: string,
  opciones: Parameters<typeof altaDeServicio>[2] & { camion?: string } = {},
): Promise<void> {
  const { camion, ...paraElAlta } = opciones;
  await servicioAdjudicado(page, titulo, numeroDeOrden, paraElAlta);
  if (camion !== undefined) {
    await agregarCamion(page, camion);
  }
  await elegirPuntual(page);
  await confirmarEtapa(page, "Iniciar ejecución");
  await expect(page.locator("[data-estado-del-servicio]")).toHaveText(
    "En ejecución",
  );
  await confirmarEtapa(page, "Finalizar servicio");
  await expect(page.locator("[data-estado-del-servicio]")).toHaveText(
    "Finalizado",
  );
}
