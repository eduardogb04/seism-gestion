import { describe, expect, it } from "vitest";
import { z } from "zod";
import { catalogo } from "../../src/dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../src/dominio/compartido/errores/error-sistema.ts";
import { identificadorDesde } from "../../src/dominio/compartido/identificador.ts";
import { ejecutarOperacion } from "../../src/server/operaciones/ejecutar.ts";
import {
  definirOperacion,
  type Llamador,
  RechazoPorCampos,
} from "../../src/server/operaciones/operacion.ts";

const llamador: Llamador = {
  actor: { tipo: "persona", usuarioId: identificadorDesde<"Usuario">("u-1") },
  rol: "operador",
};

function falsa(ejecutar: (entrada: { n: number }) => Promise<unknown>) {
  return definirOperacion({
    nombre: "prueba.hacer_algo",
    descripcion: "Operación falsa para probar el ejecutor.",
    tipo: "escritura",
    usaIa: false,
    entrada: z.object({ n: z.number() }).strict(),
    ejecutar: (_llamador, entrada) => ejecutar(entrada),
  });
}

describe("ejecutarOperacion", () => {
  it("rechaza un campo de más", async () => {
    const r = await ejecutarOperacion(
      falsa(async () => 1),
      llamador,
      {
        n: 1,
        x: 2,
      },
    );
    expect(r).toMatchObject({ ok: false, codigo: "ENTRADA" });
    expect(!r.ok && r.errores?._).toContain("Campo no permitido: x");
  });

  it("da un mensaje por campo inválido", async () => {
    const r = await ejecutarOperacion(
      falsa(async () => 1),
      llamador,
      { n: "a" },
    );
    expect(!r.ok && Object.keys(r.errores ?? {})).toEqual(["n"]);
  });

  it("devuelve el valor con una entrada válida", async () => {
    const r = await ejecutarOperacion(
      falsa(async ({ n }) => ({ doble: n * 2 })),
      llamador,
      { n: 2 },
    );
    expect(r).toEqual({ ok: true, valor: { doble: 4 } });
  });

  it("traduce un error del catálogo a su código y mensaje", async () => {
    const r = await ejecutarOperacion(
      falsa(async () => {
        throw nuevoError(catalogo.AUT_0003, {});
      }),
      llamador,
      { n: 1 },
    );
    expect(r).toMatchObject({
      ok: false,
      codigo: "AUT-0003",
      mensaje: catalogo.AUT_0003.descripcion,
    });
  });

  it("traduce RechazoPorCampos a ENTRADA con sus errores", async () => {
    const r = await ejecutarOperacion(
      falsa(async () => {
        throw new RechazoPorCampos({ titulo: "Escribí un título." });
      }),
      llamador,
      { n: 1 },
    );
    expect(r).toMatchObject({
      ok: false,
      codigo: "ENTRADA",
      errores: { titulo: "Escribí un título." },
    });
  });

  it("deja seguir un error inesperado", async () => {
    await expect(
      ejecutarOperacion(
        falsa(async () => {
          throw new Error("boom");
        }),
        llamador,
        { n: 1 },
      ),
    ).rejects.toThrow("boom");
  });

  it("los archivos por fila solo los recibe quien los declara", async () => {
    const archivo = { nombre: "a.pdf", bytes: new Uint8Array([1]) };
    const sin = await ejecutarOperacion(
      falsa(async () => 1),
      llamador,
      { n: 1 },
      null,
      { 0: archivo },
    );
    expect(sin).toMatchObject({ ok: false, codigo: "ENTRADA" });

    let recibidos: unknown = null;
    const con = definirOperacion({
      nombre: "prueba.con_filas",
      descripcion: "Operación falsa con un archivo por fila.",
      tipo: "escritura",
      usaIa: false,
      adjuntosPorFila: true,
      entrada: z.object({ n: z.number() }).strict(),
      ejecutar: async (_llamador, _entrada, _adjunto, porFila) => {
        recibidos = porFila;
        return 1;
      },
    });
    const r = await ejecutarOperacion(con, llamador, { n: 1 }, null, {
      0: archivo,
    });
    expect(r.ok).toBe(true);
    expect(recibidos).toEqual({ 0: archivo });
  });
});
