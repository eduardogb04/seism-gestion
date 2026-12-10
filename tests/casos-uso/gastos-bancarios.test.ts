import { expect, test, vi } from "vitest";
import { crearGeneradorIdCrypto } from "../../src/adaptadores/memoria/generador-id.ts";
import { crearClientePrisma } from "../../src/adaptadores/prisma/cliente.ts";
import { repositoriosPrisma } from "../../src/adaptadores/prisma/transaccion.ts";
import { crearRelojSistema } from "../../src/adaptadores/reloj/sistema.ts";
import { crearCasosUsoAbm } from "../../src/casos-uso/abm/abm.ts";
import { crearCasosUsoPagos } from "../../src/casos-uso/egresos/pagos.ts";
import type { Armado } from "../../src/infraestructura/arranque/armado.ts";
import { aDia, aFecha, creado } from "../../src/server/bancos/comun.ts";
import {
  crearGastosDelMes,
  verGastosDelMes,
} from "../../src/server/bancos/gastos-del-mes.ts";
import { conciliacionDeCuenta } from "../../src/server/bancos/lecturas.ts";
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

test("registra el resumen y los impuestos, paga y concilia por día, y admite otro lote del mes", async () => {
  await limpiarBase();
  const prisma = crearClientePrisma(uriBaseCompartida());
  try {
    armadoDePrueba.valor = {
      prisma,
      abmYPagosEn(tx) {
        const repos = repositoriosPrisma(tx);
        const dependencias = {
          transaccional: {
            ejecutar: <T>(hacer: (r: typeof repos) => Promise<T>) =>
              hacer(repos),
          },
          reloj: crearRelojSistema(),
          generadorId: crearGeneradorIdCrypto(),
        };
        return {
          abm: crearCasosUsoAbm(dependencias),
          pagos: crearCasosUsoPagos(dependencias),
        };
      },
    };
    const [admin] = await sembrarUsuarios(prisma, [ADMIN_UNO]);
    if (!admin) throw new Error("Falta el usuario de prueba.");
    const actor = { tipo: "persona", usuarioId: admin.id } as const;
    const autoria = creado(actor);
    const proveedor = await prisma.proveedor.create({
      data: {
        ...autoria,
        razonSocial: "Banco Imaginario",
        cuit: "30000000007",
      },
    });
    const cuenta = await prisma.cuenta.create({
      data: {
        ...autoria,
        nombre: proveedor.razonSocial,
        tipo: "banco",
        moneda: "ARS",
        activa: true,
        proveedorId: proveedor.id,
      },
    });
    const centro = await prisma.centroCosto.create({
      data: {
        ...autoria,
        nombre: "Administración",
        clase: "gestion_administrativa",
        activo: true,
      },
    });
    const lote = await prisma.loteExtracto.create({
      data: { ...autoria, cuentaId: cuenta.id, completo: false },
    });
    const agregar = (
      fila: number,
      fecha: string,
      descripcion: string,
      importeCentavos: bigint,
    ) =>
      prisma.extractoLinea.create({
        data: {
          ...autoria,
          fila,
          fecha: aFecha(fecha),
          descripcion,
          importeCentavos,
          cuentaId: cuenta.id,
          loteId: lote.id,
          moneda: "ARS",
          estado: "pendiente",
          huella: `inventada-${fila}`,
        },
      });
    const primero = "2026-12-07";
    const segundo = "2026-12-09";
    await agregar(1, primero, "Comisión mensual", -10000n);
    await agregar(2, primero, "IVA", -2100n);
    await agregar(3, segundo, "Comisión del paquete", -20000n);
    await agregar(4, segundo, "IVA", -4200n);
    await agregar(5, segundo, "SIRCREB", -500n);
    await agregar(6, primero, "Impuesto 25.413", -120n);
    await agregar(7, segundo, "Impuesto 25.413", -90n);
    const desconocida = await agregar(
      8,
      segundo,
      "Compra en comercio inventado",
      -600n,
    );

    const entrada = {
      cuentaId: cuenta.id,
      mes: "2026-12",
      centroCostoId: centro.id,
    };
    expect(await verGastosDelMes(cuenta.id, entrada.mes)).toMatchObject({
      proveedor: { id: proveedor.id, cuit: "30000000007" },
      centroCostoId: centro.id,
      yaCreados: [],
    });
    const resultado = await crearGastosDelMes(actor, entrada);
    const [resumen, impuestos] = resultado.egresos;
    expect(resultado.lineas).toBe(7);
    expect(resultado.egresos).toHaveLength(2);
    if (!resumen || !impuestos) throw new Error("Faltan los egresos del mes.");
    const leer = (id: string) =>
      prisma.egreso.findUniqueOrThrow({
        where: { id },
        include: {
          importes: { where: { eliminadoEn: null } },
          pagos: { orderBy: { fecha: "asc" } },
        },
      });
    const resumenGuardado = await leer(resumen.id);
    const impuestosGuardados = await leer(impuestos.id);
    expect(resumenGuardado).toMatchObject({
      concepto: "Resumen bancario Banco Imaginario Diciembre 2026",
      tipoComprobante: "resumen_bancario",
      puntoVenta: 1,
      numeroComprobanteFiscal: 202612,
      periodoFiscal: "2026-12",
      proveedorId: proveedor.id,
      fecha: aFecha("2026-12-31"),
      vencimiento: aFecha("2026-12-31"),
      importeCentavos: 36800n,
    });
    expect(resumenGuardado.importes).toHaveLength(3);
    expect(resumenGuardado.importes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          concepto: "neto_21",
          importeCentavos: 30000n,
        }),
        expect.objectContaining({ concepto: "iva_21", importeCentavos: 6300n }),
        expect.objectContaining({
          concepto: "percepcion_iibb",
          jurisdiccion: "SIRCREB",
          importeCentavos: 500n,
        }),
      ]),
    );
    expect(impuestosGuardados).toMatchObject({
      tipoComprobante: "sin_comprobante",
      importeCentavos: 210n,
      importes: [{ concepto: "impuesto_ley_25413", importeCentavos: 210n }],
    });
    const pagosDe = (egreso: typeof resumenGuardado) =>
      egreso.pagos.map((pago) => [aDia(pago.fecha), pago.importeCentavos]);
    expect(pagosDe(resumenGuardado)).toEqual([
      [primero, 12100n],
      [segundo, 24700n],
    ]);
    expect(pagosDe(impuestosGuardados)).toEqual([
      [primero, 120n],
      [segundo, 90n],
    ]);
    const grupos = await prisma.conciliacion.findMany({
      where: { cuentaId: cuenta.id, eliminadoEn: null },
      include: { vinculos: { include: { linea: true } } },
    });
    expect(grupos).toHaveLength(4);
    const { banco } = await conciliacionDeCuenta(cuenta.id);
    for (const pago of [
      ...resumenGuardado.pagos,
      ...impuestosGuardados.pagos,
    ]) {
      const grupo = grupos.find(({ vinculos }) =>
        vinculos.some(({ registro }) => registro === `pago:${pago.id}`),
      );
      const lineas =
        grupo?.vinculos.flatMap(({ linea }) =>
          linea === null ? [] : [linea],
        ) ?? [];
      expect(
        lineas.reduce((suma, linea) => suma - linea.importeCentavos, 0n),
      ).toBe(pago.importeCentavos);
      for (const linea of lineas) {
        expect(linea.fecha).toEqual(pago.fecha);
        expect(banco.find(({ id }) => id === linea.id)?.estado).toBe(
          "conciliada",
        );
      }
    }
    expect(
      await prisma.extractoLinea.findUnique({ where: { id: desconocida.id } }),
    ).toMatchObject({ estado: "pendiente" });
    expect(await verGastosDelMes(cuenta.id, entrada.mes)).toMatchObject({
      yaCreados: expect.arrayContaining([resumen.concepto, impuestos.concepto]),
      resumen: null,
      impuestos: null,
    });

    await agregar(9, segundo, "Comisión adicional", -1000n);
    await agregar(10, segundo, "IVA comisión adicional", -210n);
    await agregar(11, segundo, "IMP DEB", -50n);
    expect(await crearGastosDelMes(actor, entrada)).toMatchObject({
      lineas: 3,
      egresos: [
        { concepto: `${resumen.concepto} (2)` },
        { concepto: `${impuestos.concepto} (2)` },
      ],
    });
  } finally {
    await prisma.$disconnect();
  }
});
