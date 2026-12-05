import { describe, expect, it } from "vitest";
import { FORMATO_DE_NOMBRE } from "../../src/server/operaciones/operacion.ts";
import {
  OPERACIONES,
  operacionPorNombre,
} from "../../src/server/operaciones/registro.ts";

const TIPOS = ["lectura", "escritura", "destructiva"];
const PROHIBIDOS = [
  "actor",
  "origen",
  "creadoPor",
  "creado_por",
  "usuarioActual",
];
const CON_ROL = ["usuarios.dar_de_alta", "usuarios.editar"];
const GESTION_DE_ROLES =
  /(^|\.)(crear|editar|borrar|asignar)_(rol|roles|permiso|permisos)\b|^(roles|permisos)\./;

describe("registro de operaciones", () => {
  it("tiene las de usuarios y calendario como mínimo, con nombres únicos", () => {
    const nombres = OPERACIONES.map((op) => op.nombre);
    expect(nombres.length).toBeGreaterThanOrEqual(13);
    expect(new Set(nombres).size).toBe(nombres.length);
    expect(operacionPorNombre("usuarios.listar")).toBeDefined();
    expect(operacionPorNombre("no.existe")).toBeUndefined();
  });

  for (const op of OPERACIONES) {
    describe(op.nombre, () => {
      it("cumple el formato y declara lo obligatorio", () => {
        expect(op.nombre).toMatch(FORMATO_DE_NOMBRE);
        expect(op.descripcion.length).toBeGreaterThanOrEqual(20);
        expect(TIPOS).toContain(op.tipo);
        expect(typeof op.usaIa).toBe("boolean");
      });

      it("su entrada es strict", () => {
        const leida = op.entrada.safeParse({ __de_mas__: 1 });
        expect(leida.success).toBe(false);
        expect(
          leida.error?.issues.some((i) => i.code === "unrecognized_keys"),
        ).toBe(true);
      });

      it("no declara quién actúa", () => {
        const campos = Object.keys(op.entrada.shape);
        for (const prohibido of PROHIBIDOS) {
          expect(campos).not.toContain(prohibido);
        }
        expect(campos.includes("rol")).toBe(CON_ROL.includes(op.nombre));
      });

      it("no gestiona roles ni permisos", () => {
        expect(op.nombre).not.toMatch(GESTION_DE_ROLES);
      });
    });
  }
});
