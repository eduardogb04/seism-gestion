/**
 * Sueldos (R13): la liquidación de cada mes. Acá no se calcula nada: se
 * registra el neto de cada persona y las cargas que manda el contador. Al
 * pasar a «registrada» nacen dos egresos agregados, sin nombres (ver
 * `dominio/sueldos/egresos.ts`); volver a borrador los da de baja si nadie
 * pagó nada. Solo administradores: lo exige la acción antes de llegar acá.
 */

import { randomUUID } from "node:crypto";
import type { Prisma } from "../adaptadores/prisma/generado/client.ts";
import type { Actor } from "../dominio/compartido/actor.ts";
import { parsearImporte } from "../dominio/compartido/importe.ts";
import {
  armarEgresos,
  type EgresoArmado,
  type TipoDeLiquidacion,
} from "../dominio/sueldos/egresos.ts";
import { armado } from "../infraestructura/arranque/armado.ts";

export const CENTRO_SUELDOS = "Sueldos";
export const CENTRO_CARGAS = "Cargas sociales";

const aFecha = (dia: string) => new Date(`${dia}T00:00:00.000Z`);
const aDia = (fecha: Date | null) =>
  fecha === null ? null : fecha.toISOString().slice(0, 10);

/** Algo que se le dice a la persona: no se pudo, y por qué. */
export class ErrorDeSueldos extends Error {}

function jsonDe(actor: Actor): Prisma.InputJsonObject {
  return actor.tipo === "persona"
    ? {
        tipo: actor.tipo,
        usuarioId: actor.usuarioId,
        ...(actor.via === undefined ? {} : { via: actor.via }),
      }
    : { tipo: actor.tipo, proceso: actor.proceso };
}

export type PersonaDeLiquidacion = {
  readonly personalId: string;
  readonly nombre: string;
  readonly puesto: string | null;
  /** `null`: todavía sin neto en esta liquidación. */
  readonly netoCentavos: bigint | null;
};

export type LiquidacionLeida = {
  readonly id: string;
  readonly periodo: string;
  readonly tipo: TipoDeLiquidacion;
  readonly estado: "borrador" | "registrada";
  readonly cargasCentavos: bigint | null;
  readonly vencimientoCargas: string | null;
  readonly fechaPago: string | null;
  readonly personas: readonly PersonaDeLiquidacion[];
  readonly totalNetosCentavos: bigint;
};

const esTipo = (valor: string): valor is TipoDeLiquidacion =>
  valor === "mensual" || valor === "sac";

/** La liquidación del período y tipo, con una fila por persona activa (más las que ya tienen neto). */
export async function leerLiquidacion(
  periodo: string,
  tipo: TipoDeLiquidacion,
): Promise<LiquidacionLeida | null> {
  const { prisma } = armado();
  const liquidacion = await prisma.liquidacion.findFirst({
    where: { periodo, tipo, eliminadoEn: null },
    include: { items: true },
  });
  if (liquidacion === null) {
    return null;
  }
  const personal = await prisma.personal.findMany({
    where: {
      eliminadoEn: null,
      OR: [
        { activo: true },
        { id: { in: liquidacion.items.map(({ personalId }) => personalId) } },
      ],
    },
    orderBy: { nombre: "asc" },
  });
  const netos = new Map(
    liquidacion.items.map(({ personalId, netoCentavos }) => [
      personalId,
      netoCentavos,
    ]),
  );
  const personas = personal
    // Una liquidación registrada muestra solo a quienes cobraron.
    .filter(({ id }) => liquidacion.estado === "borrador" || netos.has(id))
    .map(({ id, nombre, puesto }) => ({
      personalId: id,
      nombre,
      puesto,
      netoCentavos: netos.get(id) ?? null,
    }));
  return {
    id: liquidacion.id,
    periodo: liquidacion.periodo,
    tipo: esTipo(liquidacion.tipo) ? liquidacion.tipo : "mensual",
    estado: liquidacion.estado === "registrada" ? "registrada" : "borrador",
    cargasCentavos: liquidacion.cargasCentavos,
    vencimientoCargas: aDia(liquidacion.vencimientoCargas),
    fechaPago: aDia(liquidacion.fechaPago),
    personas,
    totalNetosCentavos: liquidacion.items.reduce(
      (suma, { netoCentavos }) => suma + netoCentavos,
      0n,
    ),
  };
}

async function auditar(
  tx: Prisma.TransactionClient,
  actor: Actor,
  id: string,
  accion: "crear" | "actualizar",
  despues: Prisma.InputJsonObject,
): Promise<void> {
  await tx.auditoria.create({
    data: {
      entidad: "Liquidacion",
      entidadId: id,
      accion,
      despues,
      actor: jsonDe(actor),
      en: new Date(),
    },
  });
}

/** Crea el borrador del período copiando personas y netos de la última liquidación registrada del mismo tipo (o todas las personas activas en 0). */
export async function liquidarMes(
  actor: Actor,
  periodo: string,
  tipo: TipoDeLiquidacion,
): Promise<void> {
  const { prisma } = armado();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)) {
    throw new ErrorDeSueldos("El mes no es válido.");
  }
  const existente = await prisma.liquidacion.findFirst({
    where: { periodo, tipo, eliminadoEn: null },
    select: { id: true },
  });
  if (existente !== null) {
    return;
  }
  const anterior = await prisma.liquidacion.findFirst({
    where: { tipo, estado: "registrada", eliminadoEn: null },
    orderBy: { periodo: "desc" },
    include: { items: true },
  });
  const vigentes = await prisma.personal.findMany({
    where: { eliminadoEn: null },
    select: { id: true, activo: true },
  });
  const existentes = new Set(vigentes.map(({ id }) => id));
  const netos = new Map<string, bigint>(
    anterior === null
      ? vigentes
          .filter(({ activo }) => activo)
          .map(({ id }) => [id, 0n] as const)
      : anterior.items
          .filter(({ personalId }) => existentes.has(personalId))
          .map(
            ({ personalId, netoCentavos }) =>
              [personalId, netoCentavos] as const,
          ),
  );
  const id = randomUUID();
  const ahora = new Date();
  try {
    await prisma.$transaction(async (tx) => {
      await tx.liquidacion.create({
        data: {
          id,
          periodo,
          tipo,
          estado: "borrador",
          creadoEn: ahora,
          creadoPor: jsonDe(actor),
          actualizadoEn: ahora,
          actualizadoPor: jsonDe(actor),
          items: {
            create: [...netos].map(([personalId, netoCentavos]) => ({
              personalId,
              netoCentavos,
            })),
          },
        },
      });
      await auditar(tx, actor, id, "crear", {
        periodo,
        tipo,
        estado: "borrador",
      });
    });
  } catch (error) {
    // Otro pedido la creó en el medio: el índice único la frenó.
    if (
      !(error instanceof Error && "code" in error && error.code === "P2002")
    ) {
      throw error;
    }
  }
}

async function borradorDe(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<void> {
  const fila = await tx.liquidacion.findFirst({
    where: { id, eliminadoEn: null },
    select: { estado: true },
  });
  if (fila === null) {
    throw new ErrorDeSueldos("La liquidación no existe.");
  }
  if (fila.estado !== "borrador") {
    throw new ErrorDeSueldos(
      "La liquidación ya está registrada: volvela a borrador para cambiarla.",
    );
  }
}

/** El importe escrito en pesos; vacío es «sin valor». */
function pesos(texto: string, campo: string): bigint | null {
  if (texto.trim() === "") {
    return null;
  }
  const leido = parsearImporte(texto, "ARS");
  if (!leido.ok || leido.valor.centavos < 0n) {
    throw new ErrorDeSueldos(
      `${campo}: escribí un importe en pesos, por ejemplo 1.234.567,89.`,
    );
  }
  return leido.valor.centavos;
}

/** Guarda (o quita, si queda vacío) el neto de una persona en un borrador. */
export async function guardarNeto(
  actor: Actor,
  liquidacionId: string,
  personalId: string,
  texto: string,
): Promise<void> {
  const neto = pesos(texto, "El neto");
  await armado().prisma.$transaction(async (tx) => {
    await borradorDe(tx, liquidacionId);
    if (neto === null) {
      await tx.liquidacionItem.deleteMany({
        where: { liquidacionId, personalId },
      });
    } else {
      await tx.liquidacionItem.upsert({
        where: { liquidacionId_personalId: { liquidacionId, personalId } },
        create: { liquidacionId, personalId, netoCentavos: neto },
        update: { netoCentavos: neto },
      });
    }
    await tx.liquidacion.update({
      where: { id: liquidacionId },
      data: { actualizadoEn: new Date(), actualizadoPor: jsonDe(actor) },
    });
    await auditar(tx, actor, liquidacionId, "actualizar", {
      personalId,
      neto: neto === null ? null : neto.toString(),
    });
  });
}

/** Cargas del mes, su vencimiento y la fecha de pago de los sueldos. */
export async function guardarCargasYPago(
  actor: Actor,
  liquidacionId: string,
  datos: {
    readonly cargas: string;
    readonly vencimientoCargas: string;
    readonly fechaPago: string;
  },
): Promise<void> {
  const cargas = pesos(datos.cargas, "Las cargas");
  const dia = /^\d{4}-\d{2}-\d{2}$/;
  for (const valor of [datos.vencimientoCargas, datos.fechaPago]) {
    if (valor !== "" && !dia.test(valor)) {
      throw new ErrorDeSueldos("Una fecha no es válida.");
    }
  }
  await armado().prisma.$transaction(async (tx) => {
    await borradorDe(tx, liquidacionId);
    await tx.liquidacion.update({
      where: { id: liquidacionId },
      data: {
        cargasCentavos: cargas,
        vencimientoCargas:
          datos.vencimientoCargas === ""
            ? null
            : aFecha(datos.vencimientoCargas),
        fechaPago: datos.fechaPago === "" ? null : aFecha(datos.fechaPago),
        actualizadoEn: new Date(),
        actualizadoPor: jsonDe(actor),
      },
    });
    await auditar(tx, actor, liquidacionId, "actualizar", {
      cargas: cargas === null ? null : cargas.toString(),
      vencimientoCargas: datos.vencimientoCargas || null,
      fechaPago: datos.fechaPago || null,
    });
  });
}

/** El centro de costo con ese nombre; si no existe lo crea (gestión administrativa). */
async function centroDe(
  tx: Prisma.TransactionClient,
  actor: Actor,
  nombre: string,
): Promise<string> {
  const hay = await tx.centroCosto.findFirst({
    where: {
      nombre: { equals: nombre, mode: "insensitive" },
      eliminadoEn: null,
    },
    select: { id: true },
  });
  if (hay !== null) {
    return hay.id;
  }
  const id = randomUUID();
  const ahora = new Date();
  await tx.centroCosto.create({
    data: {
      id,
      nombre,
      clase: "gestion_administrativa",
      activo: true,
      creadoEn: ahora,
      creadoPor: jsonDe(actor),
      actualizadoEn: ahora,
      actualizadoPor: jsonDe(actor),
    },
  });
  await tx.auditoria.create({
    data: {
      entidad: "CentroCosto",
      entidadId: id,
      accion: "crear",
      despues: { nombre, clase: "gestion_administrativa", activo: true },
      actor: jsonDe(actor),
      en: ahora,
    },
  });
  return id;
}

async function crearEgreso(
  tx: Prisma.TransactionClient,
  actor: Actor,
  centroCostoId: string,
  egreso: EgresoArmado,
): Promise<string> {
  const id = randomUUID();
  const ahora = new Date();
  await tx.egreso.create({
    data: {
      id,
      fecha: aFecha(egreso.fecha),
      concepto: egreso.concepto,
      centroCostoId,
      importeCentavos: egreso.importeCentavos,
      importeMoneda: "ARS",
      vencimiento:
        egreso.vencimiento === null ? null : aFecha(egreso.vencimiento),
      observaciones: "Generado por la liquidación de sueldos",
      // Sin crédito fiscal ni desglose (B1).
      tipoComprobante: "liquidacion",
      creadoEn: ahora,
      creadoPor: jsonDe(actor),
      actualizadoEn: ahora,
      actualizadoPor: jsonDe(actor),
    },
  });
  await tx.auditoria.create({
    data: {
      entidad: "Egreso",
      entidadId: id,
      accion: "crear",
      despues: {
        fecha: egreso.fecha,
        concepto: egreso.concepto,
        centroCostoId,
        importe: {
          centavos: egreso.importeCentavos.toString(),
          moneda: "ARS",
        },
        vencimiento: egreso.vencimiento,
      },
      actor: jsonDe(actor),
      en: ahora,
    },
  });
  return id;
}

/** Pasa el borrador a «registrada» y crea los egresos agregados. */
export async function registrar(
  actor: Actor,
  liquidacionId: string,
): Promise<void> {
  await armado().prisma.$transaction(async (tx) => {
    await borradorDe(tx, liquidacionId);
    const liquidacion = await tx.liquidacion.findUniqueOrThrow({
      where: { id: liquidacionId },
      include: { items: true },
    });
    const { sueldos, cargas } = armarEgresos({
      periodo: liquidacion.periodo,
      tipo: esTipo(liquidacion.tipo) ? liquidacion.tipo : "mensual",
      netosCentavos: liquidacion.items.map(({ netoCentavos }) => netoCentavos),
      cargasCentavos: liquidacion.cargasCentavos,
      vencimientoCargas: aDia(liquidacion.vencimientoCargas),
      fechaPago: aDia(liquidacion.fechaPago),
    });
    if (sueldos === null && cargas === null) {
      throw new ErrorDeSueldos(
        "No hay nada para registrar: cargá algún neto o las cargas del mes.",
      );
    }
    const egresoSueldosId =
      sueldos === null
        ? null
        : await crearEgreso(
            tx,
            actor,
            await centroDe(tx, actor, CENTRO_SUELDOS),
            sueldos,
          );
    const egresoCargasId =
      cargas === null
        ? null
        : await crearEgreso(
            tx,
            actor,
            await centroDe(tx, actor, CENTRO_CARGAS),
            cargas,
          );
    await tx.liquidacion.update({
      where: { id: liquidacionId },
      data: {
        estado: "registrada",
        egresoSueldosId,
        egresoCargasId,
        actualizadoEn: new Date(),
        actualizadoPor: jsonDe(actor),
      },
    });
    await auditar(tx, actor, liquidacionId, "actualizar", {
      estado: "registrada",
    });
  });
}

/** Vuelve a borrador y da de baja los egresos: no deja si alguno ya tiene pagos. */
export async function volverABorrador(
  actor: Actor,
  liquidacionId: string,
): Promise<void> {
  await armado().prisma.$transaction(async (tx) => {
    const liquidacion = await tx.liquidacion.findFirst({
      where: { id: liquidacionId, eliminadoEn: null },
    });
    if (liquidacion === null || liquidacion.estado !== "registrada") {
      throw new ErrorDeSueldos("La liquidación no está registrada.");
    }
    const ids = [
      liquidacion.egresoSueldosId,
      liquidacion.egresoCargasId,
    ].filter((id): id is string => id !== null);
    const pagos = await tx.pago.count({
      where: { egresoId: { in: ids }, eliminadoEn: null },
    });
    if (pagos > 0) {
      throw new ErrorDeSueldos(
        "Ya hay pagos registrados contra sus egresos: anulalos antes de volver a borrador.",
      );
    }
    const ahora = new Date();
    await tx.liquidacion.update({
      where: { id: liquidacionId },
      data: {
        estado: "borrador",
        egresoSueldosId: null,
        egresoCargasId: null,
        actualizadoEn: ahora,
        actualizadoPor: jsonDe(actor),
      },
    });
    for (const id of ids) {
      await tx.egreso.update({
        where: { id },
        data: { eliminadoEn: ahora, eliminadoPor: jsonDe(actor) },
      });
      await tx.auditoria.create({
        data: {
          entidad: "Egreso",
          entidadId: id,
          accion: "eliminar",
          despues: { motivo: "La liquidación volvió a borrador" },
          actor: jsonDe(actor),
          en: ahora,
        },
      });
    }
    await auditar(tx, actor, liquidacionId, "actualizar", {
      estado: "borrador",
    });
  });
}
