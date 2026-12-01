/**
 * El vencimiento de la sesión por inactividad (R14): 2 horas sin uso, y el
 * último uso se anota como mucho cada 5 minutos. Reglas puras, sin base.
 */

import { describe, expect, test } from "vitest";
import {
  hayQueAnotarElUso,
  venceSinUso,
} from "../../src/casos-uso/sesion/sesion.ts";
import {
  crearFechaHora,
  type FechaHora,
} from "../../src/dominio/compartido/reloj.ts";

function a(hora: number, minuto: number, segundo = 0): FechaHora {
  const hecho = crearFechaHora({
    anio: 2026,
    mes: 11,
    dia: 30,
    hora,
    minuto,
    segundo,
    milisegundo: 0,
  });
  if (!hecho.ok) {
    throw new Error("fecha de prueba inválida");
  }
  return hecho.fechaHora;
}

describe("venceSinUso", () => {
  test("a 1 h 59 min 59 s todavía vale; a las 2 h vence", () => {
    expect(venceSinUso(a(10, 0), a(11, 59, 59))).toBe(false);
    expect(venceSinUso(a(10, 0), a(12, 0))).toBe(true);
  });
});

describe("hayQueAnotarElUso", () => {
  test("antes de 5 min no se escribe; desde los 5 min sí", () => {
    expect(hayQueAnotarElUso(a(10, 0), a(10, 4, 59))).toBe(false);
    expect(hayQueAnotarElUso(a(10, 0), a(10, 5))).toBe(true);
  });
});
