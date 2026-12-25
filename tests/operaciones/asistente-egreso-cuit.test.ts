/**
 * El asistente y un proveedor sin cargar cuyo CUIT no se leyó: antes de
 * proponer el egreso lo pide, y con el que escribe la persona lo da de alta.
 * Sin base ni modelo: la lectura y la base van simuladas. Datos inventados.
 */

import { beforeEach, describe, expect, test, vi } from "vitest";

const proveedor = vi.fn();
const lectura = vi.fn();

vi.mock("../../src/infraestructura/arranque/armado.ts", () => ({
  armado: () => ({
    prisma: {
      asistenteAdjunto: {
        findFirst: async () => ({ id: "a1", imagenes: [], textoQr: null }),
      },
      centroCosto: {
        findMany: async () => [
          {
            id: "c1",
            nombre: "Administración",
            clase: "gestion_administrativa",
          },
        ],
      },
      proveedor: { findFirst: proveedor },
    },
  }),
}));
vi.mock("../../src/server/ia/leer-comprobante.ts", () => ({
  leerComprobanteDeEgreso: lectura,
}));

const { prepararEgresoDeAdjunto } = await import(
  "../../src/server/asistente/egreso.ts"
);

const preparar = (cuitProveedor: string | null, sinProveedor = false) =>
  prepararEgresoDeAdjunto(
    { usuarioId: "u1", rol: "administrador" },
    {
      adjuntoId: "a1",
      servicio: null,
      gastosGenerales: true,
      cuitProveedor,
      sinProveedor,
    },
  );

beforeEach(() => {
  proveedor.mockResolvedValue(null);
  lectura.mockResolvedValue({
    ok: true,
    campos: { fecha: "2031-07-09", importe: "100,00", importeMoneda: "ARS" },
    proveedor: {
      id: null,
      razonSocial: "Ferretería Ficticia",
      cuit: null,
      condicionIva: "responsable_inscripto",
    },
    avisos: [],
    costoUsd: "0.001",
  });
});

describe("un proveedor sin cargar y sin CUIT leído", () => {
  test("pide el CUIT en vez de proponer el egreso sin proveedor", async () => {
    expect(await preparar(null)).toMatchObject({
      ok: false,
      motivo: expect.stringContaining("Ferretería Ficticia"),
    });
  });

  test("un CUIT mal escrito se vuelve a pedir", async () => {
    expect(await preparar("30-00000000-1")).toMatchObject({
      ok: false,
      motivo: expect.stringContaining("no es válido"),
    });
  });

  test("con el CUIT escrito lo propone dar de alta", async () => {
    expect(await preparar("30-00000000-7")).toMatchObject({
      ok: true,
      argumentos: { proveedorNuevo: { cuit: "30000000007" } },
    });
  });

  test("si ese CUIT ya estaba cargado, la ficha dice de quién es", async () => {
    proveedor.mockResolvedValue({ razonSocial: "Ferretería Ya Cargada" });
    const propuesta = await preparar("30000000007");
    expect(propuesta).toMatchObject({ ok: true });
    expect(JSON.stringify(propuesta)).toContain(
      "Proveedor: Ferretería Ya Cargada",
    );
  });

  test("si la persona no lo tiene, va sin proveedor", async () => {
    expect(await preparar(null, true)).toMatchObject({
      ok: true,
      argumentos: { proveedorNuevo: null },
    });
  });
});
