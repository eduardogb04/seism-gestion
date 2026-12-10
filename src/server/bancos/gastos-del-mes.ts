import {
  type DefinicionAbm,
  nombreDeMoneda,
} from "../../casos-uso/abm/definicion.ts";
import { EGRESOS } from "../../casos-uso/abm/egresos.ts";
import { reemplazarDesglose } from "../../casos-uso/egresos/desglose-de-egreso.ts";
import { proponerGastosDelMes } from "../../dominio/bancos/gastos-bancarios.ts";
import type { Actor } from "../../dominio/compartido/actor.ts";
import {
  crearImporte,
  formatearMonto,
  MONEDAS,
} from "../../dominio/compartido/importe.ts";
import { textoDelPeriodo } from "../../dominio/compartido/periodo.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import { aceptado, rechazoDeMensaje } from "../operaciones/ayudas.ts";
import {
  actualizado,
  aDia,
  aFecha,
  auditar,
  type BaseBancos,
  bloquearCuentas,
  cuentaVigente,
} from "./comun.ts";
import { conciliarEn, LINEA_SIN_CONCILIACION } from "./conciliaciones.ts";
import { NOTA_IMPUESTO } from "./gastos.ts";

const DATOS_PROVEEDOR = { id: true, razonSocial: true, cuit: true } as const;

// El extracto no trae cotización. El pago se hace en la propia moneda de la cuenta.
const EGRESOS_DE_EXTRACTO: DefinicionAbm<"Egreso"> = {
  ...EGRESOS,
  campos: {
    ...EGRESOS.campos,
    cambio: {
      tipo: "tipoDeCambio",
      etiqueta: EGRESOS.campos.cambio.etiqueta,
      importe: "importe",
      permiteFaltante: true,
    },
  },
};

async function datosDelMes(tx: BaseBancos, cuentaId: string, mes: string) {
  const cuenta = await cuentaVigente(tx, cuentaId);
  const moneda = MONEDAS.find((m) => m === cuenta.moneda);
  if (!cuenta.activa || cuenta.tipo !== "banco" || moneda === undefined) {
    throw rechazoDeMensaje("Solo para cuentas de banco.");
  }

  const desde = aFecha(`${mes}-01`);
  const hasta = aFecha(`${mes}-01`);
  hasta.setUTCMonth(hasta.getUTCMonth() + 1, 0);
  const nombreMes = textoDelPeriodo({ desde: mes, hasta: mes }).replace(
    " de ",
    " ",
  );
  const conceptoResumen = `Resumen bancario ${cuenta.nombre} ${nombreMes}`;
  const conceptoImpuestos = `Impuestos bancarios ${cuenta.nombre} ${nombreMes}`;

  const lineas = await tx.extractoLinea.findMany({
    where: {
      cuentaId,
      moneda,
      eliminadoEn: null,
      estado: "pendiente",
      vinculos: LINEA_SIN_CONCILIACION,
      fecha: { gte: desde, lte: hasta },
      importeCentavos: { lt: 0n },
    },
    orderBy: [{ fecha: "asc" }, { fila: "asc" }, { id: "asc" }],
    select: { id: true, fecha: true, descripcion: true, importeCentavos: true },
  });
  const creados = await tx.egreso.findMany({
    where: {
      eliminadoEn: null,
      pagos: { some: { cuentaId } },
      OR: [
        { concepto: { startsWith: conceptoResumen } },
        { concepto: { startsWith: conceptoImpuestos } },
      ],
    },
    orderBy: { concepto: "asc" },
    select: { concepto: true },
  });
  return {
    ...proponerGastosDelMes(
      lineas.map((linea) => ({ ...linea, fecha: aDia(linea.fecha) })),
    ),
    yaCreados: [...new Set(creados.map(({ concepto }) => concepto))],
    cuenta,
    moneda,
    fecha: aDia(hasta),
    conceptoResumen,
    conceptoImpuestos,
  };
}

export async function verGastosDelMes(cuentaId: string, mes: string) {
  const prisma = armado().prisma;
  const { cuenta, moneda, resumen, impuestos, noReconocidas, yaCreados } =
    await datosDelMes(prisma, cuentaId, mes);
  const [proveedor, centro] = await Promise.all([
    prisma.proveedor.findFirst({
      where: {
        eliminadoEn: null,
        ...(cuenta.proveedorId === null
          ? { razonSocial: { equals: cuenta.nombre, mode: "insensitive" } }
          : { id: cuenta.proveedorId }),
      },
      select: DATOS_PROVEEDOR,
      orderBy: { id: "asc" },
    }),
    prisma.centroCosto.findFirst({
      where: {
        eliminadoEn: null,
        activo: true,
        nombre: { equals: "Administración", mode: "insensitive" },
      },
      select: { id: true },
      orderBy: { id: "asc" },
    }),
  ]);
  return {
    moneda,
    resumen,
    impuestos,
    noReconocidas,
    yaCreados,
    proveedor,
    proveedorAsignado: cuenta.proveedorId !== null,
    centroCostoId: centro?.id ?? null,
  };
}

type EntradaGastosDelMes = {
  readonly cuentaId: string;
  readonly mes: string;
  readonly centroCostoId: string;
  readonly proveedorId?: string | undefined;
};

function conceptoDisponible(base: string, ocupados: readonly string[]) {
  let concepto = base;
  for (let numero = 2; ocupados.includes(concepto); numero++) {
    concepto = `${base} (${numero})`;
  }
  return concepto;
}

export async function crearGastosDelMes(
  actor: Actor,
  { cuentaId, mes, centroCostoId, proveedorId }: EntradaGastosDelMes,
) {
  const app = armado();
  return app.prisma.$transaction(
    async (tx) => {
      await bloquearCuentas(tx, [cuentaId]);
      const datos = await datosDelMes(tx, cuentaId, mes);
      const { cuenta, moneda, fecha, yaCreados } = datos;
      const resumen =
        datos.resumen && "desglose" in datos.resumen ? datos.resumen : null;
      const impuestos = datos.impuestos;
      if (resumen === null && impuestos === null) {
        if (datos.resumen && "error" in datos.resumen)
          throw rechazoDeMensaje(datos.resumen.error);
        return { egresos: [], lineas: 0 };
      }

      const bancoId = cuenta.proveedorId ?? proveedorId;
      const banco =
        bancoId === undefined
          ? null
          : await tx.proveedor.findFirst({
              where: { id: bancoId, eliminadoEn: null },
              select: DATOS_PROVEEDOR,
            });
      if (resumen !== null && !banco?.cuit) {
        throw rechazoDeMensaje("Elegí el banco como proveedor, con CUIT.");
      }
      if (cuenta.proveedorId === null && proveedorId !== undefined) {
        if (banco === null)
          throw rechazoDeMensaje("Elegí un proveedor vigente.");
        const autoria = actualizado(actor);
        await tx.cuenta.update({
          where: { id: cuentaId },
          data: { ...autoria, proveedorId: banco.id },
        });
        await auditar(
          tx,
          actor,
          "Cuenta",
          cuentaId,
          "actualizar",
          autoria.actualizadoEn,
          {
            antes: { proveedorId: null },
            despues: { proveedorId: banco.id },
          },
        );
      }

      const { abm, pagos } = app.abmYPagosEn(tx);
      const egresos: { id: string; concepto: string }[] = [];
      let lineas = 0;
      for (const { gasto, base, esResumen } of [
        { gasto: resumen, base: datos.conceptoResumen, esResumen: true },
        { gasto: impuestos, base: datos.conceptoImpuestos, esResumen: false },
      ]) {
        if (gasto === null) continue;
        const concepto = conceptoDisponible(base, yaCreados);
        const definicion: DefinicionAbm<"Egreso"> = {
          ...EGRESOS_DE_EXTRACTO,
          despuesDeCrear: ({ repos, actor, reloj, generadorId, registro }) =>
            reemplazarDesglose(
              repos,
              actor,
              reloj,
              generadorId,
              registro.valor.id,
              gasto.desglose,
            ),
        };
        const { registro } = aceptado(
          await abm.crear(actor, definicion, {
            fecha,
            vencimiento: fecha,
            concepto,
            centroCostoId,
            proveedorId: banco?.id ?? "",
            importe: formatearMonto(crearImporte(gasto.total, moneda)),
            [nombreDeMoneda("importe")]: moneda,
            ...(esResumen
              ? {
                  tipoComprobante: "resumen_bancario",
                  puntoVenta: "1",
                  numeroComprobanteFiscal: mes.replace("-", ""),
                  periodoFiscal: mes,
                }
              : {
                  tipoComprobante: "sin_comprobante",
                  observaciones: NOTA_IMPUESTO,
                }),
          }),
        );
        const id = registro.valor.id;
        for (const dia of gasto.porDia) {
          aceptado(
            await pagos.registrarPago(actor, id, {
              cuentaId,
              fecha: dia.fecha,
              importe: formatearMonto(crearImporte(dia.centavos, moneda)),
            }),
          );
          const pago = await tx.pago.findFirstOrThrow({
            where: {
              egresoId: id,
              cuentaId,
              fecha: aFecha(dia.fecha),
              eliminadoEn: null,
            },
            select: { id: true },
          });
          await conciliarEn(tx, actor, cuentaId, moneda, dia.idsLineas, [
            `pago:${pago.id}`,
          ]);
        }
        egresos.push({ id, concepto });
        lineas += gasto.lineas.length;
      }
      return { egresos, lineas };
    },
    { timeout: 30_000 },
  );
}
