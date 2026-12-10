import { estadoDeCheque } from "../../dominio/bancos/cheques.ts";
import type { Actor } from "../../dominio/compartido/actor.ts";
import type { RepositorioCheques } from "../../puertos/repositorios/cheques.ts";
import { actorAJson } from "./conversiones.ts";
import type { Prisma } from "./generado/client.ts";

export const VINCULOS_CHEQUE = {
  pago: { select: { eliminadoEn: true } },
  deposito: { select: { eliminadoEn: true } },
} as const;

export function estadoPorVinculos(
  c: Prisma.ChequeGetPayload<{ include: typeof VINCULOS_CHEQUE }>,
  entradaConciliada = false,
  salidaConciliada = false,
) {
  return estadoDeCheque({
    ...c,
    pagoVigente: c.pago?.eliminadoEn === null,
    depositoVigente: c.deposito?.eliminadoEn === null,
    entradaConciliada,
    salidaConciliada,
  });
}

export async function bloquearCheque(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT 1 FROM cheques WHERE id = ${id}::uuid FOR UPDATE`;
}

export async function actualizarCheque(
  tx: Prisma.TransactionClient,
  actor: Actor,
  id: string,
  cambios: Pick<
    Prisma.ChequeUncheckedUpdateInput,
    "pagoId" | "depositoId" | "rechazadoEn" | "motivoRechazo"
  >,
  despues: Prisma.InputJsonObject,
) {
  const en = new Date();
  const por = actorAJson(actor);
  await tx.cheque.update({
    where: { id },
    data: { ...cambios, actualizadoEn: en, actualizadoPor: por },
  });
  await tx.auditoria.create({
    data: {
      entidad: "Cheque",
      entidadId: id,
      accion: "actualizar",
      actor: por,
      en,
      despues,
    },
  });
}

export function crearRepositorioChequesPrisma(
  tx: Prisma.TransactionClient,
): RepositorioCheques {
  return {
    async crear(actor, { fechaEmision, fechaPago, ...datos }) {
      const en = new Date();
      const por = actorAJson(actor);
      const { id } = await tx.cheque.create({
        data: {
          ...datos,
          fechaEmision: new Date(`${fechaEmision}T00:00:00Z`),
          fechaPago: new Date(`${fechaPago}T00:00:00Z`),
          creadoEn: en,
          creadoPor: por,
          actualizadoEn: en,
          actualizadoPor: por,
        },
        select: { id: true },
      });
      await tx.auditoria.create({
        data: {
          entidad: "Cheque",
          entidadId: id,
          accion: "crear",
          actor: por,
          en,
          despues: {
            direccion: datos.direccion,
            formato: datos.formato,
            fechaPago,
            moneda: datos.moneda,
            importeCentavos: String(datos.importeCentavos),
          },
        },
      });
    },
    async paraEndosar(id, cuentaId) {
      await bloquearCheque(tx, id);
      const cheque = await tx.cheque.findFirst({
        where: {
          id,
          eliminadoEn: null,
          direccion: "recibido",
          cobro: { cuentaId, eliminadoEn: null },
        },
        include: VINCULOS_CHEQUE,
      });
      return cheque !== null && estadoPorVinculos(cheque) === "en_cartera"
        ? cheque
        : null;
    },
    async endosar(actor, id, pagoId) {
      await actualizarCheque(tx, actor, id, { pagoId }, { pagoId });
    },
    async bajaPorCobro(actor, cobroId) {
      const vigente = { cobroId, eliminadoEn: null };
      const inicial = await tx.cheque.findFirst({
        where: vigente,
        select: { id: true },
      });
      if (inicial === null) return true;
      await bloquearCheque(tx, inicial.id);
      const cheque = await tx.cheque.findFirst({
        where: vigente,
        include: VINCULOS_CHEQUE,
      });
      if (cheque === null || cheque.rechazadoEn !== null) return true;
      if (estadoPorVinculos(cheque) !== "en_cartera") return false;
      const en = new Date();
      const por = actorAJson(actor);
      await tx.cheque.update({
        where: { id: cheque.id },
        data: {
          eliminadoEn: en,
          eliminadoPor: por,
          actualizadoEn: en,
          actualizadoPor: por,
        },
      });
      await tx.auditoria.create({
        data: {
          entidad: "Cheque",
          entidadId: cheque.id,
          accion: "eliminar",
          actor: por,
          en,
          antes: { cobroId },
        },
      });
      return true;
    },
  };
}
