import { describe, expect, it } from "vitest";
import {
  armarEgresos,
  ultimoDiaDelPeriodo,
} from "../../src/dominio/sueldos/egresos.ts";

describe("egresos de una liquidación", () => {
  it("suma los netos, sin nombres, con fecha y vencimiento del pago", () => {
    const { sueldos, cargas } = armarEgresos({
      periodo: "2026-11",
      tipo: "mensual",
      netosCentavos: [100_000_00n, 250_000_50n],
      cargasCentavos: 80_000_00n,
      vencimientoCargas: "2026-12-10",
      fechaPago: "2026-12-03",
    });
    expect(sueldos).toEqual({
      concepto: "Sueldos noviembre 2026",
      importeCentavos: 350_000_50n,
      fecha: "2026-12-03",
      vencimiento: "2026-12-03",
    });
    expect(cargas).toEqual({
      concepto: "Cargas sociales noviembre 2026",
      importeCentavos: 80_000_00n,
      fecha: "2026-11-30",
      vencimiento: "2026-12-10",
    });
  });

  it("sin fecha de pago usa el último día del período; sin cargas no hay egreso de cargas", () => {
    const { sueldos, cargas } = armarEgresos({
      periodo: "2028-02",
      tipo: "mensual",
      netosCentavos: [5n],
      cargasCentavos: null,
      vencimientoCargas: null,
      fechaPago: null,
    });
    expect(sueldos?.fecha).toBe("2028-02-29");
    expect(sueldos?.vencimiento).toBe("2028-02-29");
    expect(cargas).toBeNull();
  });

  it("el SAC se nombra por semestre y sin netos no hay egreso de sueldos", () => {
    expect(
      armarEgresos({
        periodo: "2026-06",
        tipo: "sac",
        netosCentavos: [10n],
        cargasCentavos: 0n,
        vencimientoCargas: null,
        fechaPago: null,
      }).sueldos?.concepto,
    ).toBe("SAC primer semestre 2026");
    expect(
      armarEgresos({
        periodo: "2026-12",
        tipo: "sac",
        netosCentavos: [],
        cargasCentavos: 7n,
        vencimientoCargas: null,
        fechaPago: null,
      }),
    ).toMatchObject({ sueldos: null, cargas: { vencimiento: null } });
    expect(ultimoDiaDelPeriodo("2026-04")).toBe("2026-04-30");
  });
});
