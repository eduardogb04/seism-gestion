import { z } from "zod";
import type { Prisma } from "../../adaptadores/prisma/generado/client.ts";
import { repositoriosPrisma } from "../../adaptadores/prisma/transaccion.ts";
import { crearRelojSistema } from "../../adaptadores/reloj/sistema.ts";
import { TODAS } from "../../casos-uso/compartido/movimientos.ts";
import { facturasPorCobrar } from "../../casos-uso/servicios/cobros.ts";
import {
  crearImporte,
  MONEDAS,
  type Moneda,
} from "../../dominio/compartido/importe.ts";
import { formatearISO } from "../../dominio/compartido/reloj.ts";
import { enlaceDeVencimiento } from "../../dominio/impuestos/obligaciones.ts";
import {
  cierreDeProyeccion,
  type DatosDeProyeccion,
  proyectarCaja,
} from "../../dominio/proyeccion/calculo.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import { aDia, aFecha } from "../bancos/comun.ts";
import { saldosHoy } from "../bancos/lecturas.ts";
import { importeFiscal, sugerenciaDelVencimiento } from "../obligaciones.ts";
import { leerEntradasDeServicios } from "./servicios.ts";

export { ORIGENES } from "../../dominio/proyeccion/calculo.ts";

export const MONEDA_DE_PROYECCION = z.enum(MONEDAS).default("ARS");
const vigente = { eliminadoEn: null };

async function leerPendientes(
  tx: Prisma.TransactionClient,
): Promise<DatosDeProyeccion["pendientes"]> {
  const repos = repositoriosPrisma(tx);
  const facturas = await facturasPorCobrar(repos);
  const { filas } = await repos.pagos.porPagar({
    incluirPagados: false,
    saltear: 0,
    cantidad: TODAS,
  });
  return [
    ...facturas.map(({ factura: { valor: f }, cliente, saldo }) => ({
      id: f.id,
      fecha: f.vencimiento,
      concepto: `Factura ${f.numero}`,
      contraparte: cliente,
      enlace: `/servicios/facturas/${f.id}`,
      importe: saldo.saldo,
      origen: "factura" as const,
    })),
    ...filas.map((e) => ({
      id: e.id,
      fecha: e.vencimiento ?? e.fecha,
      concepto: e.concepto,
      contraparte: e.proveedor ?? e.centroCosto,
      enlace: `/egresos/${e.id}`,
      importe: e.saldo,
      origen: "egreso" as const,
    })),
  ];
}

async function leerRecurrentes(
  tx: Prisma.TransactionClient,
  moneda: Moneda,
  hasta: string,
): Promise<DatosDeProyeccion["recurrentes"]> {
  const gastos = await tx.gastoRecurrente.findMany({
    where: {
      ...vigente,
      activo: true,
      importeMoneda: moneda,
      desde: { lte: aFecha(hasta) },
    },
    include: {
      proveedor: { select: { razonSocial: true } },
      egresos: { select: { periodo: true } },
    },
    orderBy: [{ concepto: "asc" }, { id: "asc" }],
  });
  return gastos.map((g) => ({
    id: g.id,
    concepto: g.concepto,
    contraparte: g.proveedor?.razonSocial ?? "—",
    enlace: `/egresos/recurrentes?editar=${g.id}`,
    desde: aDia(g.desde),
    hasta: g.hasta === null ? null : aDia(g.hasta),
    frecuencia: g.frecuencia,
    diaDeVencimiento: g.diaDeVencimiento,
    importe: crearImporte(g.importeCentavos, moneda),
    estimado: g.importeEstimado,
    generados: g.egresos.flatMap(({ periodo }) =>
      periodo === null ? [] : [periodo],
    ),
  }));
}

async function leerLiquidaciones(tx: Prisma.TransactionClient) {
  const registradas = { ...vigente, estado: "registrada" };
  const periodos = await tx.liquidacion.findMany({
    where: registradas,
    select: {
      periodo: true,
      tipo: true,
      egresoCargas: { select: { eliminadoEn: true } },
    },
  });
  const ultima = await tx.liquidacion.findFirst({
    where: { ...registradas, tipo: "mensual" },
    orderBy: { periodo: "desc" },
    select: { items: { select: { netoCentavos: true } } },
  });
  return {
    sueldos:
      ultima === null
        ? null
        : {
            netoCentavos: ultima.items.reduce(
              (suma, item) => suma + item.netoCentavos,
              0n,
            ),
            diaHabitual: null,
            periodosRegistrados: periodos
              .filter((l) => l.tipo === "mensual")
              .map((l) => l.periodo),
          },
    periodosConCargas: new Set(
      periodos
        .filter(
          (l) => l.tipo === "mensual" && l.egresoCargas?.eliminadoEn === null,
        )
        .map((l) => l.periodo),
    ),
  };
}

export async function leerProyeccion(moneda: Moneda) {
  const hoy = crearRelojSistema().ahora();
  const desde = formatearISO(hoy).slice(0, 10);
  const hasta = cierreDeProyeccion(hoy);
  const { prisma } = armado();
  const datos = await prisma.$transaction(
    async (tx) => {
      const cuentas = await tx.cuenta.findMany({
        where: { ...vigente, activa: true, moneda },
        select: {
          id: true,
          nombre: true,
          saldoInicialFecha: true,
          saldoInicialCentavos: true,
        },
        orderBy: [{ nombre: "asc" }, { id: "asc" }],
      });
      const saldosPorCuenta = await saldosHoy(
        cuentas.map(({ id }) => id),
        desde,
        tx,
      );
      const cuentasSinSaldo: {
        id: string;
        nombre: string;
        enlace: string;
        inicialFuturo: string | null;
      }[] = [];
      const saldos = cuentas.flatMap((cuenta) => {
        const centavos = saldosPorCuenta[cuenta.id]?.centavos ?? null;
        if (centavos !== null) return [crearImporte(centavos, moneda)];
        cuentasSinSaldo.push({
          id: cuenta.id,
          nombre: cuenta.nombre,
          enlace: `/catalogo/cuentas/${cuenta.id}`,
          inicialFuturo:
            cuenta.saldoInicialFecha === null ||
            cuenta.saldoInicialCentavos === null
              ? null
              : aDia(cuenta.saldoInicialFecha),
        });
        return [];
      });
      const pendientes = await leerPendientes(tx);
      const { cuotas, hitos } = await leerEntradasDeServicios(tx, hoy, hasta);
      const recurrentes = await leerRecurrentes(tx, moneda, hasta);
      const { sueldos, periodosConCargas } = await leerLiquidaciones(tx);
      const vencimientos = await tx.obligacionVencimiento.findMany({
        where: {
          pagadoEn: null,
          egresoId: null,
          fecha: { gte: aFecha(desde), lte: aFecha(hasta) },
        },
        include: { obligacion: { select: { nombre: true, tipo: true } } },
        orderBy: [{ fecha: "asc" }, { id: "asc" }],
      });
      return {
        saldos,
        cuentasSinSaldo,
        pendientes,
        cuotas,
        hitos,
        recurrentes,
        sueldos,
        periodosConCargas,
        vencimientos,
      };
    },
    { isolationLevel: "RepeatableRead" },
  );

  const obligaciones: DatosDeProyeccion["obligaciones"] = await Promise.all(
    datos.vencimientos
      .filter(
        (v) =>
          v.obligacion.tipo !== "f931" ||
          !datos.periodosConCargas.has(v.periodo),
      )
      .map(async (v) => {
        const monedaSinImporte = v.importeMoneda === "USD" ? "USD" : "ARS";
        const cargado = importeFiscal(v.importeCentavos, v.importeMoneda);
        const sugerido =
          cargado === null && moneda === "ARS"
            ? await sugerenciaDelVencimiento(v)
            : null;
        return {
          id: v.id,
          fecha: aDia(v.fecha),
          concepto: `${v.obligacion.nombre} · ${v.periodo}`,
          contraparte: v.obligacion.nombre,
          enlace: enlaceDeVencimiento(v.id, v.periodo),
          importe: cargado ?? sugerido,
          monedaSinImporte,
        };
      }),
  );
  return {
    ...proyectarCaja(hoy, moneda, { ...datos, obligaciones }),
    cuentasSinSaldo: datos.cuentasSinSaldo,
  };
}
