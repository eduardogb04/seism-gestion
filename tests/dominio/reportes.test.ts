import { describe, expect, it } from "vitest";
import {
  corteDeDescartados,
  inicioDeLaHora,
  limpiarContexto,
  limpiarRuta,
} from "../../src/dominio/reportes/reportes.ts";

describe("reportes: reglas", () => {
  it("el corte de descartados es 45 días antes", () => {
    const corte = corteDeDescartados(Date.parse("2026-12-01T12:00:00.000Z"));
    expect(new Date(corte).toISOString()).toBe("2026-10-17T12:00:00.000Z");
  });

  it("el límite por hora mira la hora anterior", () => {
    const inicio = inicioDeLaHora(Date.parse("2026-12-01T12:00:00.000Z"));
    expect(new Date(inicio).toISOString()).toBe("2026-12-01T11:00:00.000Z");
  });

  it("el contexto se recorta y se queda con los últimos 10 errores", () => {
    const errores = Array.from({ length: 14 }, (_, i) => ({
      mensaje: `e${i}`,
      donde: "x".repeat(900),
      extra: "no",
    }));
    const limpio = limpiarContexto({
      navegador: "n".repeat(500),
      celular: true,
      errores,
      codigoDeError: "",
      cosa: "se pierde",
    });
    expect(limpio.navegador).toHaveLength(200);
    expect(limpio.errores).toHaveLength(10);
    expect(limpio.errores[0]?.mensaje).toBe("e4");
    expect(limpio.errores[0]?.donde).toHaveLength(300);
    expect(limpio.celular).toBe(true);
    expect(limpio.codigoDeError).toBeNull();
    expect("cosa" in limpio).toBe(false);
  });

  it("un contexto que no es un objeto queda vacío", () => {
    expect(limpiarContexto("hola").errores).toEqual([]);
  });

  it("la ruta tiene que ser de la app", () => {
    expect(limpiarRuta("/servicios/1?x=2")).toBe("/servicios/1?x=2");
    expect(limpiarRuta("//otro.com")).toBe("/");
    expect(limpiarRuta("https://otro.com")).toBe("/");
  });
});
