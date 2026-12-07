import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "../../src/app/cash-flow/exportar/route.ts";
import { leerXlsx } from "../../src/server/formatos/lector-xlsx.ts";

const doble = vi.hoisted(() => ({
  sesion: vi.fn(),
  leerCashFlow: vi.fn(),
}));

vi.mock("../../src/app/(auth)/sesion-de-cookie.ts", () => ({
  sesionActual: doble.sesion,
}));
vi.mock("../../src/server/bancos/cash-flow.ts", () => ({
  leerCashFlow: doble.leerCashFlow,
}));

const pedido = (consulta: string) =>
  new Request(`https://ejemplo.test/cash-flow/exportar?${consulta}`);

beforeEach(() => {
  vi.resetAllMocks();
  doble.sesion.mockResolvedValue({ usuario: { rol: "consulta" } });
});

it("exporta el período solicitado con una hoja por moneda y los importes de la pantalla", async () => {
  const total = { inicial: null, entradas: 1245n, salidas: 300n, final: null };
  const ars = {
    moneda: "ARS",
    total,
    filas: [{ id: "cuenta", nombre: "Banco ficticio", ...total }],
    clientes: [{ categoria: "Cliente ficticio", entradas: 1200n, salidas: 0n }],
    centros: [{ categoria: "Insumos", entradas: 0n, salidas: 300n }],
    movimientos: [{ categoria: "Interés", entradas: 45n, salidas: 0n }],
    semanas: [],
  };
  doble.leerCashFlow.mockResolvedValue([
    ars,
    {
      moneda: "USD",
      total,
      filas: [],
      clientes: [],
      centros: [],
      movimientos: [],
      semanas: [],
    },
  ]);

  const respuesta = await GET(pedido("desde=2026-11&hasta=2026-12"));
  expect(respuesta.status).toBe(200);
  expect(respuesta.headers.get("Content-Disposition")).toContain(
    'attachment; filename="SeisM-cash-flow-2026-11-a-2026-12.xlsx"',
  );
  expect(doble.leerCashFlow).toHaveBeenCalledWith({
    desde: "2026-11-01",
    hasta: "2027-01-01",
  });
  const bytes = new Uint8Array(await respuesta.arrayBuffer());
  expect(Buffer.from(bytes).includes("xl/worksheets/sheet2.xml")).toBe(true);
  expect(leerXlsx(bytes, ",")).toEqual([
    ["Cuenta", "Saldo inicial", "Entradas", "Salidas", "Saldo final"],
    [
      "Banco ficticio",
      "Sin saldo conocido",
      "12,45",
      "3,00",
      "Sin saldo conocido",
    ],
    ["Total ARS", "Sin saldo conocido", "12,45", "3,00", "Sin saldo conocido"],
    [],
    ["Entradas por cliente"],
    ["Cliente", "Importe"],
    ["Cliente ficticio", "12,00"],
    [],
    ["Salidas por centro de costo"],
    ["Centro de costo", "Importe"],
    ["Insumos", "3,00"],
    [],
    ["Movimientos de cuenta"],
    ["Clase", "Entradas", "Salidas"],
    ["Interés", "0,45", "0,00"],
  ]);
});

it("rechaza pedidos sin sesión o con un período inválido antes de leer bancos", async () => {
  doble.sesion.mockResolvedValueOnce(null);
  expect((await GET(pedido("desde=2026-11&hasta=2026-12"))).status).toBe(401);
  expect((await GET(pedido("desde=2026-13&hasta=2026-12"))).status).toBe(400);
  expect((await GET(pedido("desde=2023-12&hasta=2026-12"))).status).toBe(400);
  expect(doble.leerCashFlow).not.toHaveBeenCalled();
});
