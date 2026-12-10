/**
 * El archivo del comprobante de un egreso: el detalle fiscal lo adjunta (con el
 * nombre automático) si el egreso no tenía, y si tenía no lo reemplaza y
 * avisa; y el listado filtra los comprobantes fiscales que quedaron sin
 * archivo («sin comprobante»). Contra el Postgres del arnés. Datos inventados.
 */

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "vitest";
import { crearGeneradorIdCrypto } from "../../src/adaptadores/memoria/generador-id.ts";
import { crearClientePrisma } from "../../src/adaptadores/prisma/cliente.ts";
import { crearTransaccionalPrisma } from "../../src/adaptadores/prisma/transaccion.ts";
import { crearCasosUsoAbm } from "../../src/casos-uso/abm/abm.ts";
import { CENTROS_DE_COSTO } from "../../src/casos-uso/abm/centros-de-costo.ts";
import type { Escrito } from "../../src/casos-uso/abm/definicion.ts";
import { EGRESOS } from "../../src/casos-uso/abm/egresos.ts";
import {
  AVISO_YA_TENIA_COMPROBANTE,
  crearCasosUsoDetalleFiscal,
} from "../../src/casos-uso/egresos/detalle-fiscal.ts";
import type { Actor } from "../../src/dominio/compartido/actor.ts";
import {
  crearFechaHora,
  RelojFijo,
} from "../../src/dominio/compartido/reloj.ts";
import { nuevaClaveDocumento } from "../../src/infraestructura/arranque/almacen.ts";
import type { AlmacenDocumentos } from "../../src/puertos/almacen-documentos.ts";
import { ADMIN_UNO, sembrarUsuarios } from "./_arnes/administradores.ts";
import {
  type AlmacenTemporal,
  crearAlmacenTemporal,
} from "./_arnes/almacen-temporal.ts";
import { limpiarBase, uriBaseCompartida } from "./_arnes/base.ts";

const HOY = (() => {
  const resultado = crearFechaHora({
    anio: 2031,
    mes: 7,
    dia: 9,
    hora: 10,
    minuto: 30,
    segundo: 0,
    milisegundo: 0,
  });
  if (!resultado.ok) {
    throw new Error(resultado.mensaje);
  }
  return resultado.fechaHora;
})();

const PDF = new TextEncoder().encode("%PDF-1.4\nTique inventado\n");

let prisma: ReturnType<typeof crearClientePrisma> | undefined;
const almacenes: AlmacenTemporal[] = [];
let almacen: AlmacenDocumentos;
let admin: Actor;
let centroId: string;

function cliente(): ReturnType<typeof crearClientePrisma> {
  expect(prisma, "el cliente de Prisma no se armó").toBeDefined();
  return prisma as ReturnType<typeof crearClientePrisma>;
}

function dependencias() {
  return {
    transaccional: crearTransaccionalPrisma(cliente()),
    reloj: RelojFijo(HOY),
    generadorId: crearGeneradorIdCrypto(),
    adjuntos: { almacen, nuevaClave: nuevaClaveDocumento },
  };
}

const abm = () => crearCasosUsoAbm(dependencias());
const detalleFiscal = () => crearCasosUsoDetalleFiscal(dependencias());

async function alta(cambios: Escrito, conArchivo = false): Promise<string> {
  const resultado = await abm().crear(
    admin,
    EGRESOS,
    {
      fecha: "2031-07-03",
      concepto: "Gasoil",
      centroCostoId: centroId,
      proveedorId: "",
      servicioId: "",
      importe: "1.210,00",
      importeMoneda: "ARS",
      vencimiento: "",
      observaciones: "",
      ...cambios,
    },
    conArchivo ? { nombre: "foto.pdf", bytes: PDF } : null,
  );
  if (!resultado.ok) {
    throw new Error(`el alta no pasó: ${JSON.stringify(resultado.errores)}`);
  }
  return resultado.registro.valor.id;
}

const comprobanteDe = async (id: string) =>
  (
    await cliente().egreso.findUniqueOrThrow({
      where: { id },
      include: { comprobante: true },
    })
  ).comprobante;

beforeAll(() => {
  prisma = crearClientePrisma(uriBaseCompartida());
});

afterAll(async () => {
  await prisma?.$disconnect();
  await Promise.all(almacenes.map((usado) => usado.borrar()));
});

beforeEach(async () => {
  await limpiarBase();
  const temporal = await crearAlmacenTemporal();
  almacenes.push(temporal);
  almacen = temporal.almacen;
  const [sembrado] = await sembrarUsuarios(cliente(), [ADMIN_UNO]);
  if (sembrado === undefined) {
    throw new Error("falta el administrador sembrado");
  }
  admin = { tipo: "persona", usuarioId: sembrado.id };
  const centro = await abm().crear(admin, CENTROS_DE_COSTO, {
    nombre: "Administración",
    clase: "gestion_administrativa",
    descripcion: "",
    activo: "si",
  });
  if (!centro.ok) {
    throw new Error("no se creó el centro de costo");
  }
  centroId = centro.registro.valor.id;
});

describe("el detalle fiscal con el archivo leído", () => {
  test("un egreso sin comprobante queda con el archivo, nombrado por su comprobante", async () => {
    const id = await alta({ tipoComprobante: "ticket" });

    const resultado = await detalleFiscal().guardar(
      admin,
      id,
      {
        tipoComprobante: "factura_b",
        puntoVenta: "45",
        numeroComprobanteFiscal: "12493",
        periodoFiscal: "",
      },
      { nombre: "IMG_0001.PDF", bytes: PDF },
    );

    expect(resultado).toEqual({ ok: true, avisos: [] });
    expect((await comprobanteDe(id))?.nombre).toBe(
      "Factura B 0045-00012493.pdf",
    );
  });

  test("si ya tenía comprobante, no lo reemplaza y avisa", async () => {
    const id = await alta({ tipoComprobante: "ticket" }, true);
    const antes = await comprobanteDe(id);

    const resultado = await detalleFiscal().guardar(
      admin,
      id,
      { tipoComprobante: "ticket" },
      { nombre: "otra.pdf", bytes: PDF },
    );

    expect(resultado).toEqual({
      ok: true,
      avisos: [AVISO_YA_TENIA_COMPROBANTE],
    });
    expect((await comprobanteDe(id))?.id).toBe(antes?.id);
  });
});

describe("el filtro «sin comprobante» del listado", () => {
  test("muestra solo los comprobantes fiscales sin archivo", async () => {
    const faltante = await alta({
      concepto: "Gasoil sin archivo",
      tipoComprobante: "ticket",
    });
    await alta(
      { concepto: "Gasoil con archivo", tipoComprobante: "ticket" },
      true,
    );
    await alta({ concepto: "Recibo", tipoComprobante: "recibo" });
    await alta({ concepto: "Sin tipo" });

    const todos = await abm().listar(EGRESOS, { mes: "2031-07" });
    const filtrados = await abm().listar(EGRESOS, {
      mes: "2031-07",
      sinComprobante: "si",
    });

    expect(todos.total).toBe(4);
    expect(filtrados.registros.map(({ valor }) => valor.id)).toEqual([
      faltante,
    ]);
    expect(
      filtrados.filtros.find(({ columna }) => columna === "sinComprobante"),
    ).toMatchObject({ etiqueta: "Comprobante", elegido: "si" });
  });
});
