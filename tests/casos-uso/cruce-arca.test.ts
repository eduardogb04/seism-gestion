import { expect, test, vi } from "vitest";
import { crearGeneradorIdCrypto } from "../../src/adaptadores/memoria/generador-id.ts";
import { crearClientePrisma } from "../../src/adaptadores/prisma/cliente.ts";
import { repositoriosPrisma } from "../../src/adaptadores/prisma/transaccion.ts";
import { crearRelojSistema } from "../../src/adaptadores/reloj/sistema.ts";
import { crearCasosUsoAbm } from "../../src/casos-uso/abm/abm.ts";
import { crearCasosUsoPagos } from "../../src/casos-uso/egresos/pagos.ts";
import { claveDe } from "../../src/dominio/impuestos/cruce-arca.ts";
import type { Armado } from "../../src/infraestructura/arranque/armado.ts";
import { aFecha, creado } from "../../src/server/bancos/comun.ts";
import { crearXlsx } from "../../src/server/formatos/xlsx.ts";
import {
  cargarDesdeArca,
  subirCruce,
} from "../../src/server/impuestos/cruce-arca.ts";
import { ADMIN_UNO, sembrarUsuarios } from "./_arnes/administradores.ts";
import { limpiarBase, uriBaseCompartida } from "./_arnes/base.ts";

const { armadoDePrueba } = vi.hoisted(() => ({
  armadoDePrueba: {
    valor: undefined as Pick<Armado, "prisma" | "abmYPagosEn"> | undefined,
  },
}));

vi.mock("../../src/infraestructura/arranque/armado.ts", () => ({
  armado: () => armadoDePrueba.valor,
}));

test("el alta en lote es atómica y registra egresos pagados con su detalle fiscal", async () => {
  await limpiarBase();
  const prisma = crearClientePrisma(uriBaseCompartida());
  try {
    const abmYPagosEn: Armado["abmYPagosEn"] = (tx) => {
      const repos = repositoriosPrisma(tx);
      const dependencias = {
        transaccional: {
          ejecutar: <T>(hacer: (r: typeof repos) => Promise<T>) => hacer(repos),
        },
        reloj: crearRelojSistema(),
        generadorId: crearGeneradorIdCrypto(),
      };
      return {
        abm: crearCasosUsoAbm(dependencias),
        pagos: crearCasosUsoPagos(dependencias),
      };
    };
    armadoDePrueba.valor = { prisma, abmYPagosEn };
    const [admin] = await sembrarUsuarios(prisma, [ADMIN_UNO]);
    if (!admin) throw new Error("Falta el usuario de prueba.");
    const actor = { tipo: "persona", usuarioId: admin.id } as const;
    const autoria = creado(actor);
    const centro = await prisma.centroCosto.create({
      data: {
        ...autoria,
        nombre: "General",
        clase: "gestion_administrativa",
        activo: true,
      },
    });
    const cuenta = await prisma.cuenta.create({
      data: {
        ...autoria,
        nombre: "Caja de prueba",
        tipo: "efectivo",
        moneda: "ARS",
        activa: true,
      },
    });
    const documento = await prisma.documento.create({
      data: {
        ...autoria,
        nombre: "compras-inventadas.xlsx",
        referencia: "cruce-de-prueba",
        tipoMime:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        tamano: 1,
      },
    });
    const fecha = aFecha("2026-12-01");
    const cruce = await prisma.cruceArca.create({
      data: {
        ...autoria,
        mes: "2026-12",
        desde: fecha,
        hasta: fecha,
        documentoId: documento.id,
        nombreArchivo: documento.nombre,
        cuitReceptor: "20000000001",
      },
    });
    const crearFila = (fila: number, numero: number) => {
      const fiscal = {
        cuit: "30000000007",
        codigoTipo: "81",
        puntoVenta: 4,
        numero,
      };
      return prisma.cruceArcaLinea.create({
        data: {
          ...autoria,
          ...fiscal,
          fila,
          cruceId: cruce.id,
          clave: claveDe(fiscal),
          fecha,
          estado: "solo_arca",
          textoTipo: "81 - Tique Factura A Controladores Fiscales",
          razonSocial: "Taller Imaginario",
          moneda: "$",
          netoCentavos: 10000n,
          noGravadoCentavos: 0n,
          exentoCentavos: 0n,
          ivaCentavos: 2100n,
          totalCentavos: 12500n,
        },
      });
    };
    const primera = await crearFila(3, 123);
    const repetida = await crearFila(4, 123);
    const segunda = await crearFila(5, 124);

    await expect(
      cargarDesdeArca(actor, cruce.id, [primera.id, repetida.id], cuenta.id),
    ).rejects.toMatchObject({ errores: { _: "Ya está cargado" } });
    expect(await prisma.egreso.count()).toBe(0);
    expect(await prisma.proveedor.count()).toBe(0);
    expect(await prisma.pago.count()).toBe(0);
    expect(
      await prisma.cruceArcaLinea.count({ where: { estado: "solo_arca" } }),
    ).toBe(3);

    await expect(
      cargarDesdeArca(actor, cruce.id, [primera.id, segunda.id], cuenta.id),
    ).resolves.toEqual({ cargados: 2 });
    expect(await prisma.proveedor.findFirst()).toMatchObject({
      cuit: "30000000007",
      paraRevisar: true,
      condicionIva: "responsable_inscripto",
    });
    const egresos = await prisma.egreso.findMany({
      orderBy: { numeroComprobanteFiscal: "asc" },
      include: { pagos: true, importes: true },
    });
    expect(egresos).toHaveLength(2);
    for (const [i, egreso] of egresos.entries()) {
      expect(egreso).toMatchObject({
        fecha,
        vencimiento: fecha,
        concepto: "Compra según ARCA",
        centroCostoId: centro.id,
        importeCentavos: 12500n,
        tipoComprobante: "tique_factura_a",
        puntoVenta: 4,
        numeroComprobanteFiscal: 123 + i,
        periodoFiscal: "2026-12",
        pagos: [{ cuentaId: cuenta.id, fecha, importeCentavos: 12500n }],
      });
      expect(egreso.importes).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            concepto: "neto_21",
            importeCentavos: 10000n,
          }),
          expect.objectContaining({
            concepto: "iva_21",
            importeCentavos: 2100n,
          }),
          expect.objectContaining({ concepto: "otros", importeCentavos: 400n }),
        ]),
      );
    }
    expect(
      await prisma.cruceArcaLinea.count({
        where: { estado: "cargado", egresoId: { not: null } },
      }),
    ).toBe(2);
  } finally {
    await prisma.$disconnect();
  }
});

function excelDeArca(fechas: readonly string[]) {
  const encabezados = [
    "Fecha",
    "Tipo",
    "Punto de Venta",
    "Número Desde",
    "Número Hasta",
    "Tipo Doc. Vendedor",
    "Nro. Doc. Vendedor",
    "Denominación Vendedor",
    "Tipo Cambio",
    "Moneda",
    "Neto Gravado",
    "No Gravado",
    "Exento",
    "IVA",
    "Total",
  ];
  const filas = fechas.map((fecha, i) => [
    fecha,
    "1 - Factura A",
    "1",
    String(i + 1),
    "",
    "CUIT",
    "30000000007",
    "PROVEEDOR EJEMPLO",
    "1",
    "$",
    "100.00",
    "0.00",
    "0.00",
    "21.00",
    "121.00",
  ]);
  return {
    nombre: "Comprobantes de Compras.xlsx",
    bytes: crearXlsx([
      {
        nombre: "Hoja1",
        columnas: ["Comprobantes de Compras - CUIT 30000000007"],
        filas: [encabezados, ...filas],
      },
    ]),
  };
}

test("el Excel tiene que ser del mes elegido en la pantalla", async () => {
  const actor = {
    tipo: "persona",
    usuarioId: crypto.randomUUID() as never,
  } as const;
  const errorDe = (promesa: Promise<unknown>) =>
    promesa.then(
      () => null,
      (e: unknown) => (e as { errores?: Record<string, string> }).errores?._,
    );
  expect(
    await errorDe(subirCruce(actor, "2026-12", excelDeArca(["05/11/2026"]))),
  ).toBe(
    "Este Excel es de noviembre 2026. Elegí noviembre 2026 arriba y subilo de nuevo.",
  );
  expect(
    await errorDe(
      subirCruce(actor, "2026-11", excelDeArca(["05/11/2026", "02/12/2026"])),
    ),
  ).toBe(
    "El Excel trae comprobantes de más de un mes. Bajá de ARCA un solo mes y subilo en ese mes.",
  );
});
