import { inflateRawSync } from "node:zlib";
import { beforeEach, expect, it, vi } from "vitest";
import { armarImportacion } from "../../src/dominio/impuestos/importacion-servicios.ts";
import {
  CONFIGURACION_POR_DEFECTO,
  calcularIibb,
} from "../../src/dominio/impuestos/ingresos-brutos.ts";
import { armarLibroDeCompras } from "../../src/dominio/impuestos/libro-compras.ts";
import { armarLibroDeVentas } from "../../src/dominio/impuestos/libro-ventas.ts";
import { posicionDeIva } from "../../src/dominio/impuestos/posicion-iva.ts";
import { armarRetenciones } from "../../src/dominio/impuestos/retenciones-sufridas.ts";
import {
  armarPaquete,
  prepararCierre,
} from "../../src/server/cierre-de-mes.ts";
import type { ImpuestosDelMes } from "../../src/server/impuestos.ts";

const doble = vi.hoisted(() => ({
  egresos: vi.fn(),
  facturas: vi.fn(),
  cobros: vi.fn(),
  vencimientos: vi.fn(),
  cuentas: vi.fn(),
  descargar: vi.fn(),
}));

vi.mock("../../src/infraestructura/arranque/armado.ts", () => ({
  armado: () => ({
    prisma: {
      egreso: { findMany: doble.egresos },
      factura: { findMany: doble.facturas },
      cobro: { findMany: doble.cobros },
      obligacionVencimiento: { findMany: doble.vencimientos },
      cuenta: { findMany: doble.cuentas },
    },
    documentos: { descargar: doble.descargar },
  }),
}));

const mes = "2026-11";
const datos: ImpuestosDelMes = {
  mes,
  configuracion: CONFIGURACION_POR_DEFECTO,
  ventas: armarLibroDeVentas([], mes),
  compras: armarLibroDeCompras([], mes),
  ley25413Centavos: 0n,
  ley25413Computable: 0n,
  importacion: armarImportacion([], mes),
  posicion: posicionDeIva(
    {
      mes,
      debitoFiscal: 25000n,
      creditoFiscal: 10000n,
      creditoImportacion: 0n,
      retencionesIva: 0n,
      percepcionesIva: 0n,
    },
    0n,
  ),
  saldoAnteriorEncadenado: false,
  iibb: calcularIibb(CONFIGURACION_POR_DEFECTO, 0n, [], []),
  retenciones: armarRetenciones([], [], mes),
  paraRevisar: {
    facturasSinNumeracion: [],
    facturasSinCambio: [],
    egresosASinDesglose: [],
    retencionesSinDetalle: [],
    retencionesIibbSinJurisdiccion: [],
    importacionSinIva: [],
    egresosSinTipo: 0,
    detalleEgresosSinTipo: [],
  },
  documentos: [],
};

const fecha = new Date("2026-11-05T00:00:00Z");
const documento = (id: string, tamano = 8) => ({
  id,
  nombre: "original.pdf",
  tamano,
  eliminadoEn: null,
});
const egreso = {
  id: "egreso-ficticio",
  fecha,
  proveedor: { razonSocial: "Casa/Ficticia" },
  concepto: "Insumos",
  numeroComprobante: "007",
};
const cobro = {
  id: "cobro-de-prueba",
  fecha,
  facturaId: "factura-de-prueba",
  factura: {
    numero: "0001-00001008",
    servicio: { cliente: { razonSocial: "Cliente ficticio" } },
  },
  retenciones: [],
};

function entradasDelZip(zip: Buffer) {
  const archivos = new Map<string, Buffer>();
  let offset = 0;
  while (zip.readUInt32LE(offset) === 0x04034b50) {
    const peso = zip.readUInt32LE(offset + 18);
    const largoNombre = zip.readUInt16LE(offset + 26);
    const extra = zip.readUInt16LE(offset + 28);
    const nombre = zip.toString("utf8", offset + 30, offset + 30 + largoNombre);
    const contenido = offset + 30 + largoNombre + extra;
    archivos.set(
      nombre,
      inflateRawSync(zip.subarray(contenido, contenido + peso)),
    );
    offset = contenido + peso;
  }
  return archivos;
}

beforeEach(() => {
  vi.resetAllMocks();
  doble.egresos.mockResolvedValue([]);
  doble.facturas.mockResolvedValue([]);
  doble.cobros.mockResolvedValue([]);
  doble.vencimientos.mockResolvedValue([]);
  doble.cuentas.mockResolvedValue([]);
  doble.descargar.mockResolvedValue({ bytes: Buffer.from("%PDF-1.4") });
});

it("arma y abre el paquete con los libros, comprobantes y faltantes", async () => {
  doble.egresos.mockResolvedValue([
    { ...egreso, comprobante: documento("adjunto-uno") },
    {
      ...egreso,
      id: "egreso-con-igual-numero",
      comprobante: documento("adjunto-dos"),
    },
    { ...egreso, id: "egreso-pendiente", comprobante: null },
  ]);
  doble.cobros.mockResolvedValue([
    cobro,
    { ...cobro, id: "otro-cobro-de-prueba" },
  ]);
  doble.vencimientos.mockResolvedValue([
    { id: "obligacion-ficticia", periodo: mes, obligacion: { nombre: "IVA" } },
  ]);
  doble.cuentas.mockResolvedValue([
    {
      id: "banco-ficticio",
      nombre: "Banco ficticio",
      _count: { lineasExtracto: 3 },
    },
  ]);

  const cierre = await prepararCierre(datos);
  expect(cierre.faltantes).toHaveLength(5);
  expect(cierre.faltantes).toContainEqual({
    motivo: "Conciliación bancaria",
    texto: "3 líneas del extracto de Banco ficticio sin conciliar en 2026-11",
    enlace: "/catalogo/cuentas/banco-ficticio?tab=conciliar",
  });
  const paquete = await armarPaquete(datos, cierre);
  const archivos = entradasDelZip(paquete.zip);
  expect(archivos.get(`SeisM-impuestos-${mes}.xlsx`)?.readUInt32LE(0)).toBe(
    0x04034b50,
  );
  expect(
    [...archivos.keys()].filter((nombre) => nombre.startsWith("libro-iva/")),
  ).toHaveLength(4);
  expect(
    archivos
      .get("comprobantes/2026-11-05_egreso_Casa_Ficticia_007.pdf")
      ?.toString(),
  ).toBe("%PDF-1.4");
  expect(
    archivos.has("comprobantes/2026-11-05_egreso_Casa_Ficticia_007-2.pdf"),
  ).toBe(true);
  expect(archivos.get("resumen.txt")?.toString()).toContain("Faltantes (5)");
  expect(archivos.get("resumen.txt")?.toString()).toContain(
    "A pagar: ARS 150,00",
  );
});

it("sobre 200 MB incluye enlaces y evita leer los adjuntos", async () => {
  doble.egresos.mockResolvedValue([
    {
      ...egreso,
      comprobante: documento("adjunto-grande", 200 * 1024 * 1024 + 1),
    },
  ]);

  const cierre = await prepararCierre(datos);
  expect(cierre.soloLibros).toBe(true);
  const paquete = await armarPaquete(datos, cierre);
  const archivos = entradasDelZip(paquete.zip);
  expect(paquete.soloLibros).toBe(true);
  expect(doble.descargar).not.toHaveBeenCalled();
  expect(archivos.get("comprobantes/enlaces.txt")?.toString()).toContain(
    "/documentos/adjunto-grande",
  );
  expect([...archivos.keys()].some((nombre) => nombre.endsWith(".pdf"))).toBe(
    false,
  );
});
