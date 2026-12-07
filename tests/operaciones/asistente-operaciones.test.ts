import { describe, expect, it } from "vitest";
import {
  buscarEnElRegistro,
  excluidaDelAsistente,
  operacionesDelAsistente,
} from "../../src/server/asistente/operaciones.ts";
import { OPERACIONES } from "../../src/server/operaciones/registro.ts";

describe("lo que el asistente ve del registro", () => {
  const visibles = operacionesDelAsistente(OPERACIONES);

  it("deja afuera lo que usa IA, recibe archivos o es del MCP, las subidas, los tokens o la IA", () => {
    expect(visibles.length).toBeGreaterThan(100);
    for (const op of visibles) {
      expect(op.usaIa).toBe(false);
      expect(op.adjunto ?? "no").toBe("no");
      expect(op.adjuntosPorFila).not.toBe(true);
      expect(op.nombre).not.toMatch(/mcp|token|oauth|conexion|subida|_ia$/);
    }
    const afuera = OPERACIONES.filter(excluidaDelAsistente).map(
      (o) => o.nombre,
    );
    expect(afuera).toContain("configuracion.guardar_ia");
    expect(afuera).toContain("documentos.pedir_subida");
  });

  it("usuarios sí entran y las que tildan hitos y crean recordatorios también", () => {
    const nombres = visibles.map((o) => o.nombre);
    expect(nombres).toContain("usuarios.dar_de_alta");
    expect(nombres).toContain("servicios.marcar_hito");
    expect(nombres).toContain("calendario.crear_recordatorio");
  });

  it("la búsqueda devuelve hasta 8 con nombre, descripción, tipo y esquema", () => {
    const r = buscarEnElRegistro(visibles, "proveedores") as {
      nombre: string;
      tipo: string;
      entrada: Record<string, unknown>;
    }[];
    expect(r.length).toBeGreaterThan(0);
    expect(r.length).toBeLessThanOrEqual(8);
    expect(r.map((o) => o.nombre)).toContain("proveedores.listar");
    expect(r[0]?.entrada.type).toBe("object");
    expect(r[0]?.entrada).not.toHaveProperty("$schema");
  });
});
