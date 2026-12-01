import { describe, expect, it } from "vitest";
import {
  leerPeriodo,
  mesesDelPeriodo,
  periodoDePreset,
  presetDe,
  rangoDelPeriodo,
  textoDelPeriodo,
} from "../../src/dominio/compartido/periodo.ts";

const hoy = "2026-11";
const esteMes = { desde: hoy, hasta: hoy };

describe("período", () => {
  it("resuelve los atajos", () => {
    expect(periodoDePreset("mes-anterior", "2026-01")).toEqual({
      desde: "2025-12",
      hasta: "2025-12",
    });
    expect(periodoDePreset("ultimos-3-meses", "2026-02")).toEqual({
      desde: "2025-12",
      hasta: "2026-02",
    });
    expect(periodoDePreset("este-anio", hoy)).toEqual({
      desde: "2026-01",
      hasta: "2026-12",
    });
    expect(periodoDePreset("anio-anterior", hoy)).toEqual({
      desde: "2025-01",
      hasta: "2025-12",
    });
    expect(presetDe(periodoDePreset("este-anio", hoy), hoy)).toBe("este-anio");
    expect(presetDe({ desde: "2026-03", hasta: "2026-04" }, hoy)).toBeNull();
  });

  it("lee la dirección: sin nada es el defecto, un mes viejo es desde=hasta", () => {
    expect(leerPeriodo({}, esteMes)).toEqual({
      periodo: esteMes,
      invalido: false,
    });
    expect(leerPeriodo({ mes: "2026-08" }, esteMes).periodo).toEqual({
      desde: "2026-08",
      hasta: "2026-08",
    });
    expect(
      leerPeriodo({ desde: "2026-11", hasta: "2026-09" }, esteMes).periodo,
    ).toEqual({ desde: "2026-09", hasta: "2026-11" });
    expect(leerPeriodo({ desde: "2026-09" }, esteMes).periodo).toEqual({
      desde: "2026-09",
      hasta: "2026-09",
    });
  });

  it("rechaza formato roto y más de 36 meses", () => {
    expect(leerPeriodo({ desde: "2026-13" }, esteMes)).toEqual({
      periodo: esteMes,
      invalido: true,
    });
    expect(
      leerPeriodo({ desde: "2026-1", hasta: "2026-2" }, esteMes).invalido,
    ).toBe(true);
    expect(
      leerPeriodo({ desde: "2020-01", hasta: "2026-01" }, esteMes).invalido,
    ).toBe(true);
    expect(
      leerPeriodo({ desde: "2024-01", hasta: "2026-12" }, esteMes).invalido,
    ).toBe(false);
  });

  it("da el tramo con el último día excluido, también en diciembre", () => {
    expect(rangoDelPeriodo({ desde: "2026-09", hasta: "2026-11" })).toEqual({
      desde: "2026-09-01",
      hasta: "2026-12-01",
    });
    expect(rangoDelPeriodo({ desde: "2026-12", hasta: "2026-12" })).toEqual({
      desde: "2026-12-01",
      hasta: "2027-01-01",
    });
    expect(mesesDelPeriodo({ desde: "2025-12", hasta: "2026-02" })).toBe(3);
  });

  it("lo escribe en castellano", () => {
    expect(textoDelPeriodo({ desde: "2026-09", hasta: "2026-11" })).toBe(
      "Septiembre a noviembre de 2026",
    );
    expect(textoDelPeriodo(esteMes)).toBe("Noviembre de 2026");
    expect(textoDelPeriodo({ desde: "2026-11", hasta: "2027-02" })).toBe(
      "Noviembre de 2026 a febrero de 2027",
    );
    expect(textoDelPeriodo({ desde: "2026-01", hasta: "2026-12" })).toBe(
      "Todo 2026",
    );
  });
});
