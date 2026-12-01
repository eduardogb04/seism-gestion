import { describe, expect, it } from "vitest";
import {
  estadoDeReloj,
  relojesDe,
  vencimientoDe,
} from "../../src/dominio/camiones/relojes.ts";

describe("relojes de inspección de un camión", () => {
  it("suma el plazo de cada tipo", () => {
    expect(vencimientoDe("visual_externa", "2026-03-10")).toBe("2027-03-10");
    expect(vencimientoDe("visual_interna", "2026-03-10")).toBe("2028-03-10");
    expect(vencimientoDe("estanqueidad", "2026-03-10")).toBe("2031-03-10");
    expect(vencimientoDe("espesores", "2026-03-10")).toBe("2031-03-10");
  });

  it("el 29 de febrero cae el 28 si el año de llegada no es bisiesto", () => {
    expect(vencimientoDe("visual_externa", "2028-02-29")).toBe("2029-02-28");
    expect(vencimientoDe("visual_interna", "2028-02-29")).toBe("2030-02-28");
  });

  it("estado: sin dato, vigente, por vencer y vencido", () => {
    expect(estadoDeReloj(null, "2026-11-30", 30)).toBe("sin_dato");
    expect(estadoDeReloj("2027-02-01", "2026-11-30", 30)).toBe("vigente");
    expect(estadoDeReloj("2026-12-30", "2026-11-30", 30)).toBe("por_vencer");
    expect(estadoDeReloj("2026-11-30", "2026-11-30", 30)).toBe("por_vencer");
    expect(estadoDeReloj("2026-11-29", "2026-11-30", 30)).toBe("vencido");
  });

  it("el reloj de cada tipo es su inspección más nueva", () => {
    const relojes = relojesDe(
      [
        { tipo: "visual_externa", fecha: "2025-01-10" },
        { tipo: "visual_externa", fecha: "2026-01-10" },
        { tipo: "estanqueidad", fecha: "2020-05-01" },
      ],
      "2026-11-30",
    );
    expect(relojes.map((r) => [r.tipo, r.ultima, r.estado])).toEqual([
      ["visual_externa", "2026-01-10", "vigente"],
      ["visual_interna", null, "sin_dato"],
      ["estanqueidad", "2020-05-01", "vencido"],
      ["espesores", null, "sin_dato"],
    ]);
  });
});
