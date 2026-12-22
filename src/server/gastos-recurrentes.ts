/**
 * Gastos recurrentes (R12): crea los egresos pendientes de cada período que
 * todavía no existen. Se llama al abrir Egresos y el Inicio; es idempotente
 * (un egreso por gasto y período: lo garantiza el índice único parcial) y, sin
 * gastos activos, es una sola consulta.
 *
 * Un período cuyo egreso se dio de baja a mano no se vuelve a generar.
 */

import { randomUUID } from "node:crypto";
import { hoyISO } from "../casos-uso/compartido/hoy.ts";
import {
  nombreDelPeriodo,
  periodosHastaHoy,
  vencimientoDelPeriodo,
} from "../dominio/gastos-recurrentes/periodos.ts";
import { armado } from "../infraestructura/arranque/armado.ts";

const ACTOR = { tipo: "sistema", proceso: "gastos-recurrentes" } as const;
const UNICO_REPETIDO = "P2002";

export const OBSERVACION_GENERADO = "Generado por gasto recurrente";
export const OBSERVACION_ESTIMADO = "Importe estimado: corregir con la factura";

const aFecha = (dia: string) => new Date(`${dia}T00:00:00.000Z`);

/** Crea los egresos que faltan hasta el mes de hoy y dice cuántos creó. */
export async function generarPendientes(): Promise<number> {
  const { prisma } = armado();
  const gastos = await prisma.gastoRecurrente.findMany({
    where: { activo: true, eliminadoEn: null },
  });
  if (gastos.length === 0) {
    return 0;
  }
  const hoy = hoyISO();
  const existentes = await prisma.egreso.findMany({
    where: { gastoRecurrenteId: { in: gastos.map(({ id }) => id) } },
    select: { gastoRecurrenteId: true, periodo: true },
  });
  const hechos = new Set(
    existentes.map(
      ({ gastoRecurrenteId, periodo }) => `${gastoRecurrenteId}|${periodo}`,
    ),
  );
  let creados = 0;
  for (const gasto of gastos) {
    const faltan = periodosHastaHoy(
      {
        desde: gasto.desde.toISOString().slice(0, 10),
        hasta:
          gasto.hasta === null ? null : gasto.hasta.toISOString().slice(0, 10),
        frecuencia: gasto.frecuencia,
      },
      hoy,
    ).filter((periodo) => !hechos.has(`${gasto.id}|${periodo}`));
    for (const periodo of faltan) {
      const id = randomUUID();
      const ahora = new Date();
      const fecha = `${periodo}-01`;
      const vencimiento = vencimientoDelPeriodo(
        periodo,
        gasto.diaDeVencimiento,
      );
      const concepto = `${gasto.concepto} · ${nombreDelPeriodo(periodo)}`;
      const observaciones = gasto.importeEstimado
        ? `${OBSERVACION_GENERADO}. ${OBSERVACION_ESTIMADO}`
        : OBSERVACION_GENERADO;
      try {
        await prisma.$transaction(async (tx) => {
          await tx.egreso.create({
            data: {
              id,
              fecha: aFecha(fecha),
              concepto,
              centroCostoId: gasto.centroCostoId,
              proveedorId: gasto.proveedorId,
              servicioId: gasto.servicioId,
              importeCentavos: gasto.importeCentavos,
              importeMoneda: gasto.importeMoneda,
              vencimiento: aFecha(vencimiento),
              observaciones,
              gastoRecurrenteId: gasto.id,
              periodo,
              // Sin crédito fiscal ni desglose (B1).
              tipoComprobante: "recibo",
              creadoEn: ahora,
              creadoPor: ACTOR,
              actualizadoEn: ahora,
              actualizadoPor: ACTOR,
            },
          });
          await tx.auditoria.create({
            data: {
              entidad: "Egreso",
              entidadId: id,
              accion: "crear",
              despues: {
                fecha,
                concepto,
                centroCostoId: gasto.centroCostoId,
                proveedorId: gasto.proveedorId,
                servicioId: gasto.servicioId,
                importe: {
                  centavos: gasto.importeCentavos.toString(),
                  moneda: gasto.importeMoneda,
                },
                vencimiento,
                observaciones,
                gastoRecurrenteId: gasto.id,
                periodo,
              },
              actor: ACTOR,
              en: ahora,
            },
          });
        });
        creados += 1;
      } catch (error) {
        // Otro pedido lo creó en el medio: el índice único lo frenó.
        if (
          !(
            error instanceof Error &&
            "code" in error &&
            error.code === UNICO_REPETIDO
          )
        ) {
          throw error;
        }
      }
    }
  }
  return creados;
}
