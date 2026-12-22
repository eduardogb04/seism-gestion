/** El día de hoy en la zona del negocio (UTC−3): entre las 21 y las 24 todavía no cambió de día. */

import { afterEach, describe, expect, test, vi } from "vitest";
import { diasHasta, hoyISO } from "../../src/casos-uso/compartido/hoy.ts";

afterEach(() => vi.useRealTimers());

describe("hoy", () => {
  test("cambia de día a la medianoche de la Argentina, no a la de UTC", () => {
    expect(hoyISO(new Date("2031-01-01T02:59:59Z"))).toBe("2030-12-31");
    expect(hoyISO(new Date("2031-01-01T03:00:00Z"))).toBe("2031-01-01");
  });

  test("los días que faltan salen de ese hoy", () => {
    vi.useFakeTimers({ now: new Date("2031-01-01T02:00:00Z") });
    expect(diasHasta("2030-12-31")).toBe(0);
    expect(diasHasta("2031-01-02")).toBe(2);
    expect(diasHasta("2030-12-30T00:00:00.000Z")).toBe(-1);
  });
});
