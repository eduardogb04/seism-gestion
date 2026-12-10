/**
 * Los comprobantes que se cargan con su archivo: el archivo que subió el
 * lector de la pantalla (campo oculto `subidaId`) se adjunta al guardar, solo
 * si la subida es de la misma persona y está recibida, y se gasta recién con
 * la operación hecha; y el alta o la edición de un egreso con comprobante
 * fiscal sin archivo vuelven con un aviso (no un error). Sin base: la sesión,
 * la base y el almacén son dobles. Datos inventados.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { ArchivoSubido } from "../../src/casos-uso/documentos/documentos.ts";
import { ejecutarOperacion } from "../../src/server/operaciones/ejecutar.ts";
import { definirOperacion } from "../../src/server/operaciones/operacion.ts";

const USUARIO = "11111111-1111-4111-8111-111111111111";
const OTRO = "22222222-2222-4222-8222-222222222222";
const SUBIDA = "33333333-3333-4333-8333-333333333333";
const PDF = new TextEncoder().encode("%PDF-1.4\nfactura inventada\n");

const doble = vi.hoisted(() => ({
  subida: null as null | {
    id: string;
    usuarioId: string;
    estado: string;
    referencia: string | null;
    nombre: string;
  },
  marcadas: [] as string[],
  retiradas: [] as string[],
  crear: vi.fn(),
  guardar: vi.fn(),
}));

vi.mock("next/navigation.js", () => ({
  redirect: (destino: string) => {
    throw new Error(`redirect ${destino}`);
  },
}));
vi.mock("../../src/app/(auth)/sesion-actual.ts", () => ({
  DESTINO_SIN_SESION: "/ingresar",
  sesionExigida: async () => ({
    usuario: { id: USUARIO, rol: "operador", email: "x@ejemplo.test" },
  }),
}));
vi.mock("../../src/infraestructura/arranque/armado.ts", () => ({
  armado: () => ({
    prisma: {
      subida: {
        findUnique: async ({ where }: { where: { id: string } }) =>
          doble.subida?.id === where.id ? doble.subida : null,
        updateMany: async ({ where }: { where: { id: string } }) => {
          doble.marcadas.push(where.id);
          return { count: 1 };
        },
      },
    },
    almacen: {
      leer: async () => PDF,
      retirar: async (referencia: string) => {
        doble.retiradas.push(referencia);
      },
    },
    abm: { crear: doble.crear, guardar: doble.guardar },
  }),
}));

const { ejecutarConArchivoDesdePantalla } = await import(
  "../../src/app/_ui/operacion-desde-pantalla.ts"
);
const { AVISO_SIN_ARCHIVO, escriturasDe } = await import(
  "../../src/server/operaciones/catalogo.ts"
);

const recibidos: (ArchivoSubido | null)[] = [];
const CON_ARCHIVO = definirOperacion({
  nombre: "pruebas.guardar_con_archivo",
  descripcion: "Guarda algo con un archivo opcional.",
  tipo: "escritura",
  usaIa: false,
  adjunto: "opcional",
  entrada: z.object({ cosa: z.string() }).strict(),
  async ejecutar(_llamador, _entrada, adjunto) {
    recibidos.push(adjunto);
    return { ok: true as const };
  },
});

function formulario(campos: Record<string, string | File>): FormData {
  const datos = new FormData();
  for (const [clave, valor] of Object.entries(campos)) {
    datos.append(clave, valor);
  }
  return datos;
}

beforeEach(() => {
  recibidos.length = 0;
  doble.marcadas.length = 0;
  doble.retiradas.length = 0;
  doble.subida = {
    id: SUBIDA,
    usuarioId: USUARIO,
    estado: "recibida",
    referencia: `subidas/${SUBIDA}`,
    nombre: "ticket-combustible.pdf",
  };
  doble.crear.mockReset();
  doble.guardar.mockReset();
});

describe("el archivo que subió el lector de la pantalla", () => {
  it("sin archivo elegido, se adjunta el de la subida y se gasta al salir bien", async () => {
    const resultado = await ejecutarConArchivoDesdePantalla(
      CON_ARCHIVO,
      { cosa: "x" },
      formulario({ subidaId: SUBIDA }),
    );

    expect(resultado.ok).toBe(true);
    expect(recibidos).toEqual([
      { nombre: "ticket-combustible.pdf", bytes: PDF },
    ]);
    expect(doble.marcadas).toEqual([SUBIDA]);
    expect(doble.retiradas).toEqual([`subidas/${SUBIDA}`]);
  });

  it("una subida de otra persona no se adjunta: vuelve el error al lado del archivo leído y no corre nada", async () => {
    doble.subida = {
      ...(doble.subida as NonNullable<typeof doble.subida>),
      usuarioId: OTRO,
    };

    const resultado = await ejecutarConArchivoDesdePantalla(
      CON_ARCHIVO,
      { cosa: "x" },
      formulario({ subidaId: SUBIDA }),
    );

    expect(resultado).toMatchObject({
      ok: false,
      codigo: "ENTRADA",
      errores: { subidaId: expect.stringContaining("ya no está disponible") },
    });
    expect(recibidos).toEqual([]);
    expect(doble.marcadas).toEqual([]);
  });

  it("una subida todavía sin recibir tampoco se adjunta", async () => {
    doble.subida = {
      ...(doble.subida as NonNullable<typeof doble.subida>),
      estado: "pendiente",
      referencia: null,
    };

    const resultado = await ejecutarConArchivoDesdePantalla(
      CON_ARCHIVO,
      { cosa: "x" },
      formulario({ subidaId: SUBIDA }),
    );

    expect(resultado.ok).toBe(false);
    expect(recibidos).toEqual([]);
  });

  it("si la persona eligió otro archivo en el campo, gana el elegido y la subida queda sin usar", async () => {
    const elegido = new File(
      [new TextEncoder().encode("%PDF-otro")],
      "otro.pdf",
    );

    const resultado = await ejecutarConArchivoDesdePantalla(
      CON_ARCHIVO,
      { cosa: "x" },
      formulario({ archivo: elegido, subidaId: SUBIDA }),
    );

    expect(resultado.ok).toBe(true);
    expect(recibidos[0]?.nombre).toBe("otro.pdf");
    expect(doble.marcadas).toEqual([]);
  });

  it("si la operación falla, la subida no se gasta: sirve para el próximo intento", async () => {
    const resultado = await ejecutarConArchivoDesdePantalla(
      CON_ARCHIVO,
      { cosa: 3 },
      formulario({ subidaId: SUBIDA }),
    );

    expect(resultado).toMatchObject({ ok: false, codigo: "ENTRADA" });
    expect(doble.marcadas).toEqual([]);
  });
});

describe("el aviso de un egreso con comprobante fiscal sin archivo", () => {
  const llamador = {
    actor: { tipo: "persona" as const, usuarioId: USUARIO as never },
    rol: "operador" as const,
  };
  const registro = (
    tipoComprobante: string | null,
    comprobanteId: string | null,
  ) => ({
    ok: true,
    registro: {
      valor: { id: "e1", tipoComprobante, comprobanteId, concepto: "Gasoil" },
    },
  });
  const crear = () => {
    const op = escriturasDe("Egreso")?.crear;
    expect(op).toBeDefined();
    return op as NonNullable<typeof op>;
  };
  const editar = () => {
    const op = escriturasDe("Egreso")?.editar;
    expect(op).toBeDefined();
    return op as NonNullable<typeof op>;
  };

  it("una factura creada sin archivo se crea igual y avisa", async () => {
    doble.crear.mockResolvedValue(registro("factura_a", null));

    const resultado = await ejecutarOperacion(crear(), llamador, {
      concepto: "Gasoil",
    });

    expect(resultado).toEqual({
      ok: true,
      valor: { id: "e1", avisos: [AVISO_SIN_ARCHIVO] },
    });
  });

  it("una nota de crédito editada sin archivo también avisa", async () => {
    doble.guardar.mockResolvedValue(registro("nc_b", null));

    const resultado = await ejecutarOperacion(editar(), llamador, {
      id: "e1",
      concepto: "Gasoil",
    });

    expect(resultado).toEqual({
      ok: true,
      valor: { id: "e1", avisos: [AVISO_SIN_ARCHIVO] },
    });
  });

  it("con archivo, o con un tipo que no es fiscal (recibo, resumen, sin comprobante), no avisa", async () => {
    for (const [tipo, documento] of [
      ["factura_a", "d1"],
      ["recibo", null],
      ["resumen_bancario", null],
      ["sin_comprobante", null],
      [null, null],
    ] as const) {
      doble.crear.mockResolvedValue(registro(tipo, documento));
      const resultado = await ejecutarOperacion(crear(), llamador, {
        concepto: "Gasoil",
      });
      expect(resultado).toEqual({ ok: true, valor: { id: "e1" } });
    }
  });
});
