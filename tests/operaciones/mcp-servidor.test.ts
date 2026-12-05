import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  crearLimiteDeLlamadas,
  crearServidorMcp,
  nombreDeHerramienta,
  operacionesPublicadas,
  type RegistroDeLlamada,
} from "../../src/server/mcp/servidor.ts";
import {
  definirOperacion,
  type Operacion,
} from "../../src/server/operaciones/operacion.ts";
import { OPERACIONES } from "../../src/server/operaciones/registro.ts";

const LECTURA = definirOperacion({
  nombre: "pruebas.listar_cosas",
  descripcion: "Lista cosas de prueba.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object({ n: z.number().optional() }).strict(),
  async ejecutar(_l, { n }) {
    return { cosas: [n ?? 0] };
  },
});
const CON_IA = definirOperacion({
  nombre: "pruebas.leer_con_ia",
  descripcion: "Usa la IA del sistema.",
  tipo: "lectura",
  usaIa: true,
  entrada: z.object({}).strict(),
  async ejecutar() {
    return {};
  },
});
const ESCRITURA = definirOperacion({
  nombre: "pruebas.crear_cosa",
  descripcion: "Escribe.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({}).strict(),
  async ejecutar() {
    return { id: "1" };
  },
});
const DESTRUCTIVA = definirOperacion({
  nombre: "pruebas.borrar_cosa",
  descripcion: "Borra.",
  tipo: "destructiva",
  usaIa: false,
  entrada: z.object({}).strict(),
  async ejecutar() {
    return { ok: true };
  },
});

describe("qué se publica", () => {
  it("todo lo que no usa la IA del sistema: lecturas, escrituras y destructivas", () => {
    const publicadas = operacionesPublicadas([
      LECTURA,
      CON_IA,
      ESCRITURA,
      DESTRUCTIVA,
    ]);
    expect(publicadas.map((o) => o.nombre)).toEqual([
      "pruebas.listar_cosas",
      "pruebas.crear_cosa",
      "pruebas.borrar_cosa",
    ]);
  });

  it("con el registro real: nada publicado usa la IA, y las de IA quedan afuera", () => {
    const publicadas = operacionesPublicadas(OPERACIONES);
    for (const op of publicadas) {
      expect(op.usaIa).toBe(false);
    }
    expect(publicadas.some((o) => o.tipo === "escritura")).toBe(true);
    expect(publicadas.some((o) => o.tipo === "destructiva")).toBe(true);
    expect(publicadas.map((o) => o.nombre)).not.toContain(
      "configuracion.guardar_ia",
    );
    expect(nombreDeHerramienta("servicios.listar")).toBe("servicios__listar");
  });
});

describe("tools/list y tools/call (sin base)", () => {
  async function conectar(
    ops: readonly Operacion[],
    extra: Partial<Parameters<typeof crearServidorMcp>[0]> = {},
  ) {
    const llamadas: RegistroDeLlamada[] = [];
    const servidor = crearServidorMcp({
      operaciones: ops,
      usuarioId: "11111111-1111-4111-8111-111111111111",
      rol: "operador",
      permitida: () => true,
      registrar: async (l) => {
        llamadas.push(l);
      },
      ...extra,
    });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const cliente = new Client({ name: "prueba", version: "1" });
    await Promise.all([servidor.connect(a), cliente.connect(b)]);
    return { cliente, llamadas };
  }

  it("lista lo publicable, con el esquema y las anotaciones por tipo", async () => {
    const { cliente } = await conectar([
      LECTURA,
      CON_IA,
      ESCRITURA,
      DESTRUCTIVA,
    ]);
    const { tools } = await cliente.listTools();
    expect(tools.map((t) => t.name)).toEqual([
      "pruebas__listar_cosas",
      "pruebas__crear_cosa",
      "pruebas__borrar_cosa",
    ]);
    expect(tools[0]?.annotations).toEqual({ readOnlyHint: true });
    expect(tools[1]?.annotations).toEqual({
      readOnlyHint: false,
      destructiveHint: false,
    });
    expect(tools[2]?.annotations).toEqual({
      readOnlyHint: false,
      destructiveHint: true,
    });
    expect(tools[0]?.inputSchema.additionalProperties).toBe(false);
    expect(tools[0]?.description).toBe("Lista cosas de prueba.");
  });

  it("llama, registra sin contenido, y una herramienta que usa IA no existe", async () => {
    const { cliente, llamadas } = await conectar([LECTURA, CON_IA, ESCRITURA]);
    const ok = await cliente.callTool({
      name: "pruebas__listar_cosas",
      arguments: { n: 3 },
    });
    expect(ok.structuredContent).toEqual({ cosas: [3] });
    expect(llamadas).toEqual([
      {
        operacion: "pruebas.listar_cosas",
        tipo: "lectura",
        ok: true,
        codigo: null,
        duracionMs: expect.any(Number),
      },
    ]);
    const malo = await cliente.callTool({
      name: "pruebas__listar_cosas",
      arguments: { actor: "x" },
    });
    expect(malo.isError).toBe(true);
    const ia = await cliente.callTool({
      name: "pruebas__leer_con_ia",
      arguments: {},
    });
    expect(ia.isError).toBe(true);
    const escritura = await cliente.callTool({
      name: "pruebas__crear_cosa",
      arguments: {},
    });
    expect(escritura.isError).toBeFalsy();
    expect(escritura.structuredContent).toEqual({ id: "1" });
  });

  it("al pasar el límite responde un error claro", async () => {
    const limite = crearLimiteDeLlamadas(2);
    const { cliente } = await conectar([LECTURA], {
      permitida: (u) => limite(u, 1000),
    });
    await cliente.callTool({ name: "pruebas__listar_cosas", arguments: {} });
    await cliente.callTool({ name: "pruebas__listar_cosas", arguments: {} });
    const r = await cliente.callTool({
      name: "pruebas__listar_cosas",
      arguments: {},
    });
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r.content)).toContain("por minuto");
  });
});

describe("el límite de llamadas", () => {
  it("120 por minuto por usuario, en ventana deslizante", () => {
    const permitida = crearLimiteDeLlamadas();
    for (let i = 0; i < 120; i++) expect(permitida("u", 1000)).toBe(true);
    expect(permitida("u", 1000)).toBe(false);
    expect(permitida("otro", 1000)).toBe(true);
    expect(permitida("u", 61_001)).toBe(true);
  });
});

describe("aislamiento del token", () => {
  function archivos(carpeta: string): string[] {
    return readdirSync(carpeta, { withFileTypes: true }).flatMap((e) => {
      const ruta = join(carpeta, e.name);
      if (e.isDirectory()) {
        return ruta
          .replaceAll("\\", "/")
          .endsWith("src/adaptadores/prisma/generado")
          ? []
          : archivos(ruta);
      }
      return /\.(ts|tsx)$/.test(e.name) ? [ruta] : [];
    });
  }

  it("el encabezado Authorization y el Bearer solo se leen en el MCP y en OAuth", () => {
    const fuera = archivos("src")
      .map((r) => r.replaceAll("\\", "/"))
      .filter(
        (r) =>
          // Llamadas salientes (Google, OpenRouter) y el log, que oculta el encabezado: no leen el de un pedido.
          !r.startsWith("src/adaptadores/") &&
          r !== "src/infraestructura/log.ts" &&
          !r.startsWith("src/server/mcp/") &&
          !r.startsWith("src/app/oauth/") &&
          !r.startsWith("src/app/api/mcp/"),
      )
      .filter((r) => /authorization|bearer/i.test(readFileSync(r, "utf8")));
    expect(fuera).toEqual([]);
  });

  it("ni el asistente ni src/app/ia conocen el conector", () => {
    const tocan = archivos("src")
      .map((r) => r.replaceAll("\\", "/"))
      .filter((r) => /^src\/(app\/ia|server\/ia|server\/asistente)\//.test(r))
      .filter((r) => /server\/mcp|api\/mcp|mcp_/.test(readFileSync(r, "utf8")));
    expect(tocan).toEqual([]);
  });
});
