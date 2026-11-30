import { describe, expect, test } from "vitest";
import {
  nombreDelPeriodo,
  periodosHastaHoy,
  proximoVencimiento,
  vencimientoDelPeriodo,
} from "../../src/dominio/gastos-recurrentes/periodos.ts";

describe("periodosHastaHoy", () => {
  test("mensual: cada mes desde el de `desde` hasta el de hoy inclusive", () => {
    expect(
      periodosHastaHoy(
        { desde: "2026-09-15", hasta: null, frecuencia: "mensual" },
        "2026-11-03",
      ),
    ).toEqual(["2026-09", "2026-10", "2026-11"]);
  });

  test("bimestral y trimestral cuentan desde el mes de `desde`", () => {
    expect(
      periodosHastaHoy(
        { desde: "2026-01-10", hasta: null, frecuencia: "bimestral" },
        "2026-06-30",
      ),
    ).toEqual(["2026-01", "2026-03", "2026-05"]);
    expect(
      periodosHastaHoy(
        { desde: "2025-11-01", hasta: null, frecuencia: "trimestral" },
        "2026-11-30",
      ),
    ).toEqual(["2025-11", "2026-02", "2026-05", "2026-08", "2026-11"]);
  });

  test("anual: uno por año, cruzando de año", () => {
    expect(
      periodosHastaHoy(
        { desde: "2024-12-31", hasta: null, frecuencia: "anual" },
        "2026-12-01",
      ),
    ).toEqual(["2024-12", "2025-12", "2026-12"]);
  });

  test("no pasa el mes de `hasta` y no genera nada si `desde` es futuro", () => {
    expect(
      periodosHastaHoy(
        { desde: "2026-01-01", hasta: "2026-03-15", frecuencia: "mensual" },
        "2026-11-30",
      ),
    ).toEqual(["2026-01", "2026-02", "2026-03"]);
    expect(
      periodosHastaHoy(
        { desde: "2027-01-01", hasta: null, frecuencia: "mensual" },
        "2026-11-30",
      ),
    ).toEqual([]);
  });
});

describe("vencimientoDelPeriodo", () => {
  test("el día 31 cae en el último día del mes que no lo tiene", () => {
    expect(vencimientoDelPeriodo("2026-02", 31)).toBe("2026-02-28");
    expect(vencimientoDelPeriodo("2028-02", 31)).toBe("2028-02-29");
    expect(vencimientoDelPeriodo("2026-04", 31)).toBe("2026-04-30");
    expect(vencimientoDelPeriodo("2026-01", 31)).toBe("2026-01-31");
    expect(vencimientoDelPeriodo("2026-11", 5)).toBe("2026-11-05");
  });
});

describe("nombreDelPeriodo", () => {
  test("mes en letras y año", () => {
    expect(nombreDelPeriodo("2026-11")).toBe("noviembre 2026");
  });
});

describe("proximoVencimiento", () => {
  const base = { desde: "2026-01-01", hasta: null, diaDeVencimiento: 10 };
  test("el de este mes si todavía no pasó, si no el siguiente de la grilla", () => {
    expect(
      proximoVencimiento({ ...base, frecuencia: "mensual" }, "2026-11-05"),
    ).toBe("2026-11-10");
    expect(
      proximoVencimiento({ ...base, frecuencia: "mensual" }, "2026-11-30"),
    ).toBe("2026-12-10");
    expect(
      proximoVencimiento({ ...base, frecuencia: "trimestral" }, "2026-11-30"),
    ).toBe("2027-01-10");
  });
  test("antes de `desde`, el primero; vencido `hasta`, ninguno", () => {
    expect(
      proximoVencimiento(
        { ...base, desde: "2027-03-01", frecuencia: "mensual" },
        "2026-11-30",
      ),
    ).toBe("2027-03-10");
    expect(
      proximoVencimiento(
        { ...base, hasta: "2026-12-31", frecuencia: "mensual" },
        "2026-12-30",
      ),
    ).toBeNull();
  });
});
