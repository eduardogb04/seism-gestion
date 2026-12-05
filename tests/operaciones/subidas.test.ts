import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  nombreAdmitido,
  TOPE_DE_DOCUMENTO,
  validarArchivo,
} from "../../src/casos-uso/documentos/documentos.ts";
import {
  evaluarRecepcion,
  hashDeToken,
  leerConTope,
  nuevoToken,
} from "../../src/server/subidas-nucleo.ts";

const fila = {
  id: "11111111-1111-4111-8111-111111111111",
  usuarioId: "u1",
  tokenHash: hashDeToken("bueno"),
  nombre: "plano.pdf",
  tamanoDeclarado: 8,
  estado: "pendiente" as "pendiente" | "recibida" | "usada" | "vencida",
  referencia: null as string | null,
  tamano: null,
  expiraEn: new Date(Date.now() + 600_000),
};

const base = { prisma: {} as never, almacen: {} as never };
vi.mock("../../src/infraestructura/arranque/armado.ts", () => ({
  armado: () => base,
}));

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 1, 2, 3, 4]);
const flujo = (...trozos: Uint8Array[]) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      for (const t of trozos) {
        c.enqueue(t);
      }
      c.close();
    },
  });

describe("reglas de recepción", () => {
  const ahora = new Date();
  it("el token es de 43 caracteres base64url y distinto cada vez", () => {
    expect(nuevoToken()).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(nuevoToken()).not.toBe(nuevoToken());
  });
  it("token equivocado o ausente: 403", () => {
    for (const t of ["malo", null]) {
      const r = evaluarRecepcion(fila, t, ahora, 8);
      expect(r.ok === false && r.estado).toBe(403);
    }
  });
  it("ya recibida o usada: 409; vencida: 410", () => {
    const usada = evaluarRecepcion(
      { ...fila, estado: "usada" },
      "bueno",
      ahora,
      8,
    );
    expect(usada.ok === false && usada.estado).toBe(409);
    const vieja = evaluarRecepcion(
      { ...fila, expiraEn: new Date(ahora.getTime() - 1) },
      "bueno",
      ahora,
      8,
    );
    expect(vieja.ok === false && vieja.estado).toBe(410);
  });
  it("Content-Length por encima del tope: 413; distinto del declarado: 400", () => {
    const grande = evaluarRecepcion(
      fila,
      "bueno",
      ahora,
      TOPE_DE_DOCUMENTO + 1,
    );
    expect(grande.ok === false && grande.estado).toBe(413);
    const otro = evaluarRecepcion(fila, "bueno", ahora, 9);
    expect(otro.ok === false && otro.estado).toBe(400);
    expect(evaluarRecepcion(fila, "bueno", ahora, 8).ok).toBe(true);
  });
});

describe("cuerpo y archivo", () => {
  it("corta en el tope sin guardar nada", async () => {
    expect(await leerConTope(flujo(PDF, PDF), 10)).toBeNull();
    expect((await leerConTope(flujo(PDF), 10))?.length).toBe(8);
  });
  it("extensión no admitida o firma que no coincide: rechazo", () => {
    for (const n of ["a.docm", "a.xlsm", "a.svg", "a.html", "a", "a.exe"]) {
      expect(nombreAdmitido(n)).toBe(false);
    }
    expect(nombreAdmitido("a.PDF")).toBe(true);
    const r = validarArchivo({
      nombre: "a.pdf",
      bytes: new Uint8Array([1, 2, 3]),
    });
    expect(r.ok).toBe(false);
    expect(validarArchivo({ nombre: "a.pdf", bytes: PDF }).ok).toBe(true);
  });
  it("el tope pasa de 100 MB y rechaza un byte más", () => {
    const r = validarArchivo({
      nombre: "a.pdf",
      bytes: new Uint8Array(TOPE_DE_DOCUMENTO + 1),
    });
    expect(r.ok === false && r.mensaje).toContain("100 MB");
  });
});

describe("con la base y el almacén simulados", () => {
  const cambios: unknown[] = [];
  beforeEach(() => {
    cambios.length = 0;
    base.almacen = {
      guardar: (c: string) => Promise.resolve(c),
      leer: () => Promise.resolve(PDF),
      retirar: () => Promise.resolve(),
    } as never;
    base.prisma = {
      subida: {
        findUnique: () => Promise.resolve(fila),
        updateMany: ({ where }: { where: { estado: string } }) =>
          Promise.resolve({ count: where.estado === fila.estado ? 1 : 0 }),
        update: (a: unknown) => {
          cambios.push(a);
          return Promise.resolve(fila);
        },
      },
    } as never;
  });

  it("segundo PUT sobre la misma subida: 409", async () => {
    const { recibirSubida } = await import("../../src/server/subidas.ts");
    fila.estado = "pendiente";
    // la primera reserva gana; la segunda ve que ya no está pendiente
    const primero = await recibirSubida(fila.id, "bueno", 8, flujo(PDF));
    expect(primero.ok).toBe(true);
    fila.estado = "recibida";
    const segundo = await recibirSubida(fila.id, "bueno", 8, flujo(PDF));
    expect(segundo.ok === false && segundo.estado).toBe(409);
    fila.estado = "pendiente";
  });

  it("tomarSubida de otro usuario: DOM-0009, sin revelar que existe", async () => {
    const { tomarSubida } = await import("../../src/server/subidas.ts");
    fila.estado = "recibida";
    fila.referencia = `subidas/${fila.id}`;
    const ajeno = {
      actor: { tipo: "persona", usuarioId: "otro" },
      rol: "operador",
    };
    await expect(tomarSubida(ajeno as never, fila.id)).rejects.toMatchObject({
      codigo: "DOM-0009",
    });
    const propio = {
      actor: { tipo: "persona", usuarioId: "u1" },
      rol: "operador",
    };
    const archivo = await tomarSubida(propio as never, fila.id);
    expect(archivo.nombre).toBe("plano.pdf");
    fila.estado = "pendiente";
  });
});
