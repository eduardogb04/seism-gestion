import { Prisma } from "../../adaptadores/prisma/generado/client.ts";
import {
  grupoValido,
  proponerConciliaciones,
} from "../../dominio/bancos/conciliacion.ts";
import type { Actor } from "../../dominio/compartido/actor.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import { rechazoDeMensaje } from "../operaciones/ayudas.ts";
import {
  actualizado,
  aDia,
  auditar,
  type BaseBancos,
  bloquearCuentas,
  creado,
  cuentaBancaria,
} from "./comun.ts";
import { registrosBancarios } from "./lecturas.ts";

export const LINEA_SIN_CONCILIACION = {
  none: { conciliacion: { eliminadoEn: null } },
};

export async function lineaPendiente(
  tx: BaseBancos,
  cuentaId: string,
  id: string,
) {
  await cuentaBancaria(tx, cuentaId);
  const linea = await tx.extractoLinea.findFirst({
    where: {
      id,
      cuentaId,
      eliminadoEn: null,
      estado: "pendiente",
      vinculos: LINEA_SIN_CONCILIACION,
    },
  });
  if (linea === null)
    throw rechazoDeMensaje("La línea ya no está pendiente en esta cuenta.");
  return linea;
}

async function candidatos(
  tx: BaseBancos,
  cuentaId: string,
  moneda: string,
  seleccion?: {
    readonly lineas: readonly string[];
    readonly registros: readonly string[];
  },
) {
  // En serie: dentro de una transacción, pg no admite consultas en paralelo.
  const lineas = await tx.extractoLinea.findMany({
    where: {
      cuentaId,
      moneda,
      eliminadoEn: null,
      estado: "pendiente",
      vinculos: LINEA_SIN_CONCILIACION,
      ...(seleccion ? { id: { in: [...seleccion.lineas] } } : {}),
    },
  });
  const registros = await registrosBancarios(
    tx,
    [cuentaId],
    undefined,
    seleccion?.registros,
  );
  const vinculados = await tx.conciliacionVinculo.findMany({
    where: {
      registro: { not: null },
      conciliacion: { cuentaId, eliminadoEn: null },
    },
    select: { registro: true },
  });
  const ocupados = new Set(vinculados.map((v) => v.registro));
  return {
    lineas: lineas.map((l) => ({
      id: l.id,
      cuentaId,
      centavos: l.importeCentavos,
      fecha: aDia(l.fecha),
    })),
    registros: registros.filter(
      (r) => r.moneda === moneda && !ocupados.has(r.id),
    ),
  };
}

async function bloquearRegistros(tx: BaseBancos, registros: readonly string[]) {
  // Las anulaciones toman la misma fila al escribir. El candado precede a la relectura.
  const tablas = [
    ["cobro", Prisma.sql`cobros`],
    ["movimiento", Prisma.sql`movimientos_cuenta`],
    ["pago", Prisma.sql`pagos`],
  ] as const;
  for (const [tipo, tabla] of tablas) {
    const ids = registros
      .filter((r) => r.startsWith(`${tipo}:`))
      .map((r) => r.slice(tipo.length + 1));
    if (ids.length > 0) {
      const seleccion = Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`));
      await tx.$queryRaw`SELECT 1 FROM ${tabla} WHERE id IN (${seleccion}) ORDER BY id FOR UPDATE`;
    }
  }
}

async function guardarGrupo(
  tx: BaseBancos,
  actor: Actor,
  cuentaId: string,
  lineas: readonly string[],
  registros: readonly string[],
) {
  const autoria = creado(actor);
  const grupo = await tx.conciliacion.create({
    data: {
      cuentaId,
      ...autoria,
      vinculos: {
        create: [
          ...lineas.map((lineaId) => ({ lineaId })),
          ...registros.map((registro) => ({ registro })),
        ],
      },
    },
  });
  await auditar(
    tx,
    actor,
    "Conciliacion",
    grupo.id,
    "crear",
    autoria.creadoEn,
    {
      despues: { cuentaId, lineas: [...lineas], registros: [...registros] },
    },
  );
  return grupo.id;
}

export async function conciliarEn(
  tx: BaseBancos,
  actor: Actor,
  cuentaId: string,
  moneda: string,
  idsLineas: readonly string[],
  idsRegistros: readonly string[],
) {
  await bloquearRegistros(tx, idsRegistros);
  const { lineas, registros } = await candidatos(tx, cuentaId, moneda, {
    lineas: idsLineas,
    registros: idsRegistros,
  });
  if (
    lineas.length !== idsLineas.length ||
    registros.length !== idsRegistros.length
  ) {
    throw rechazoDeMensaje(
      "Alguna de las líneas o de los registros seleccionados ya no está disponible.",
    );
  }
  if (!grupoValido(cuentaId, lineas, registros))
    throw rechazoDeMensaje(
      idsRegistros.length === 0
        ? "Elegí al menos dos líneas pendientes que sumen cero."
        : "Las líneas y los registros tienen que sumar exactamente lo mismo.",
    );
  return guardarGrupo(tx, actor, cuentaId, idsLineas, idsRegistros);
}

export async function conciliarGrupo(
  actor: Actor,
  cuentaId: string,
  lineas: readonly string[],
  registros: readonly string[],
) {
  return armado().prisma.$transaction(async (tx) => {
    await bloquearCuentas(tx, [cuentaId]);
    const cuenta = await cuentaBancaria(tx, cuentaId);
    return {
      id: await conciliarEn(
        tx,
        actor,
        cuentaId,
        cuenta.moneda,
        lineas,
        registros,
      ),
    };
  });
}

export async function anularEntreSi(
  actor: Actor,
  cuentaId: string,
  idsLineas: readonly string[],
) {
  return conciliarGrupo(actor, cuentaId, idsLineas, []);
}

export async function conciliarPropuestas(
  actor: Actor,
  cuentaId: string,
  esperadas: readonly {
    readonly lineaId: string;
    readonly registroId: string;
  }[],
) {
  return armado().prisma.$transaction(
    async (tx) => {
      await bloquearCuentas(tx, [cuentaId]);
      const cuenta = await cuentaBancaria(tx, cuentaId);
      await bloquearRegistros(
        tx,
        esperadas.map((p) => p.registroId),
      );
      const { lineas, registros } = await candidatos(
        tx,
        cuentaId,
        cuenta.moneda,
      );
      const propuestas = new Map(
        proponerConciliaciones(lineas, registros).map((p) => [
          p.lineaId,
          p.registroId,
        ]),
      );
      if (
        new Set(esperadas.map((p) => p.lineaId)).size !== esperadas.length ||
        esperadas.some((p) => propuestas.get(p.lineaId) !== p.registroId)
      ) {
        throw rechazoDeMensaje(
          "Cambiaron las propuestas. Actualizá la pantalla y volvé a confirmarlas.",
        );
      }
      for (const { lineaId, registroId } of esperadas) {
        await guardarGrupo(tx, actor, cuentaId, [lineaId], [registroId]);
      }
      return { conciliadas: esperadas.length };
    },
    { timeout: 20_000 },
  );
}

export async function desconciliar(actor: Actor, cuentaId: string, id: string) {
  return armado().prisma.$transaction(async (tx) => {
    await bloquearCuentas(tx, [cuentaId]);
    await cuentaBancaria(tx, cuentaId);
    const autoria = actualizado(actor);
    const { count } = await tx.conciliacion.updateMany({
      where: { id, cuentaId, eliminadoEn: null },
      data: {
        ...autoria,
        eliminadoEn: autoria.actualizadoEn,
        eliminadoPor: autoria.actualizadoPor,
      },
    });
    if (count !== 1)
      throw rechazoDeMensaje("La conciliación ya no está activa.");
    await auditar(
      tx,
      actor,
      "Conciliacion",
      id,
      "eliminar",
      autoria.actualizadoEn,
      { antes: { cuentaId, motivo: "desconciliación manual" } },
    );
    return { ok: true };
  });
}

export async function decidirLinea(
  actor: Actor,
  cuentaId: string,
  id: string,
  decision: "otra" | "descartar" | "ignorar",
  motivo: string,
) {
  return armado().prisma.$transaction(async (tx) => {
    await bloquearCuentas(tx, [cuentaId]);
    await cuentaBancaria(tx, cuentaId);
    const linea = await tx.extractoLinea.findFirst({
      where: {
        id,
        cuentaId,
        eliminadoEn: null,
        estado: decision === "ignorar" ? "pendiente" : "posible_repetida",
        vinculos: LINEA_SIN_CONCILIACION,
      },
    });
    if (linea === null) throw rechazoDeMensaje("La línea ya cambió de estado.");
    if (decision === "ignorar" && motivo.trim() === "")
      throw rechazoDeMensaje("Escribí el motivo para ignorar la línea.");
    const autoria = actualizado(actor);
    const estado = decision === "otra" ? "pendiente" : "ignorada";
    const razon = decision === "descartar" ? "Repetida" : motivo.trim() || null;
    await tx.extractoLinea.update({
      where: { id },
      data: { ...autoria, estado, motivo: razon },
    });
    await auditar(
      tx,
      actor,
      "ExtractoLinea",
      id,
      "actualizar",
      autoria.actualizadoEn,
      {
        antes: { estado: linea.estado },
        despues: { estado, motivo: razon },
      },
    );
    return { ok: true };
  });
}
