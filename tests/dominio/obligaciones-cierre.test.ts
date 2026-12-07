import { describe, expect, it } from "vitest";
import {
  armarFaltantes,
  faltantesDeBancos,
  nombreDeComprobante,
} from "../../src/dominio/impuestos/cierre.ts";

it("el cierre lista una advertencia por cuenta con líneas sin conciliar", () => {
  expect(
    faltantesDeBancos("2026-11", [
      { id: "uno", nombre: "Banco Ficticio", pendientes: 2 },
      { id: "dos", nombre: "Caja Ficticia", pendientes: 0 },
      { id: "tres", nombre: "Banco de Prueba", pendientes: 1 },
    ]),
  ).toEqual([
    {
      motivo: "Conciliación bancaria",
      texto: "2 líneas del extracto de Banco Ficticio sin conciliar en 2026-11",
      enlace: "/catalogo/cuentas/uno?tab=conciliar",
    },
    {
      motivo: "Conciliación bancaria",
      texto: "1 línea del extracto de Banco de Prueba sin conciliar en 2026-11",
      enlace: "/catalogo/cuentas/tres?tab=conciliar",
    },
  ]);
});

import {
  importeSugerido,
  periodosDelAnio,
  vencimientoPorDefecto,
} from "../../src/dominio/impuestos/obligaciones.ts";

describe("vencimientos fiscales", () => {
  const mensual = {
    periodicidad: "mensual",
    dia: 31,
    mesAnual: null,
    activa: true,
  } as const;

  it("vence al mes siguiente y ajusta el día al último del mes", () => {
    expect(vencimientoPorDefecto(mensual, "2026-03")).toBe("2026-04-30");
    expect(vencimientoPorDefecto(mensual, "2026-12")).toBe("2027-01-31");
    expect(vencimientoPorDefecto(mensual, "2028-01")).toBe("2028-02-29");
    expect(vencimientoPorDefecto(mensual, "2027-01")).toBe("2027-02-28");
  });

  it("omite obligaciones inactivas y las que no tienen fecha configurada", () => {
    expect(
      vencimientoPorDefecto({ ...mensual, activa: false }, "2026-01"),
    ).toBeNull();
    expect(
      vencimientoPorDefecto({ ...mensual, dia: null }, "2026-01"),
    ).toBeNull();
  });

  it("el período anual es diciembre y vence en el mes configurado del año siguiente", () => {
    const anual = { ...mensual, periodicidad: "anual", mesAnual: 6 } as const;
    expect(periodosDelAnio(2026, "anual")).toEqual(["2026-12"]);
    expect(periodosDelAnio(2026, "mensual")).toHaveLength(12);
    expect(vencimientoPorDefecto(anual, "2026-11")).toBeNull();
    expect(vencimientoPorDefecto(anual, "2026-12")).toBe("2027-06-30");
  });

  it("sugiere solo IVA a pagar o IIBB con saldos calculados", () => {
    expect(importeSugerido("iva", 444n, [])).toEqual({
      centavos: 444n,
      moneda: "ARS",
    });
    expect(importeSugerido("iva", -444n, [])).toBeNull();
    expect(importeSugerido("iibb", 0n, [300n, 200n])).toEqual({
      centavos: 500n,
      moneda: "ARS",
    });
    expect(importeSugerido("iibb", 0n, [300n, -800n])).toEqual({
      centavos: -500n,
      moneda: "ARS",
    });
    expect(importeSugerido("iibb", 0n, [300n, null])).toBeNull();
    expect(importeSugerido("iibb", 0n, [])).toBeNull();
    expect(importeSugerido("otra", 444n, [200n])).toBeNull();
  });
});

describe("cierre mensual", () => {
  it("consolida hallazgos repetidos sin juntar motivos distintos del mismo registro", () => {
    const factura = {
      motivo: "Factura sin número",
      texto: "Cliente ficticio",
      enlace: "/facturas/1",
    };
    const cambio = { ...factura, motivo: "Factura sin cambio" };
    expect(armarFaltantes([factura, cambio], [factura])).toEqual([
      factura,
      cambio,
    ]);
  });

  it("conserva el formato legible y neutraliza separadores y caracteres de Windows", () => {
    expect(
      nombreDeComprobante({
        fecha: "2026-03-01",
        tipo: "factura",
        contraparte: "Compañía A/B: Norte",
        numero: '12*? "34"',
        nombre: "original.PDF",
      }),
    ).toBe("2026-03-01_factura_Compañía A_B_ Norte_12_ _34_.pdf");
    expect(
      nombreDeComprobante({
        fecha: "2026-03-01",
        tipo: "egreso",
        contraparte: "",
        numero: null,
        nombre: "archivo",
      }),
    ).toBe("2026-03-01_egreso_sin contraparte_sin número");
  });
});
