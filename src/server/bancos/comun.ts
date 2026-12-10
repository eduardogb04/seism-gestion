import { z } from "zod";
import { actorAJson } from "../../adaptadores/prisma/conversiones.ts";
import type { Prisma } from "../../adaptadores/prisma/generado/client.ts";
import { EGRESOS } from "../../casos-uso/abm/egresos.ts";
import type { Actor } from "../../dominio/compartido/actor.ts";
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import { esDiaValido } from "../../dominio/compartido/reloj.ts";
import { rechazoDeMensaje } from "../operaciones/ayudas.ts";
import type { Llamador } from "../operaciones/operacion.ts";

export type BaseBancos = Prisma.TransactionClient;
export const ID_BANCARIO = z.uuid();
export const DIA_BANCARIO = z
  .string()
  .refine(esDiaValido, "Ingresá una fecha válida.");
export const CLASES = [
  "transferencia",
  "aporte_socio",
  "retiro_socio",
  "interes",
  "ajuste",
] as const;

export const aDia = (fecha: Date) => fecha.toISOString().slice(0, 10);
export const aFecha = (dia: string) => new Date(`${dia}T00:00:00.000Z`);
export const diaAnterior = (dia: string) =>
  aDia(new Date(aFecha(dia).getTime() - 86_400_000));

export function puedeRegistrar(rol: Llamador["rol"]): boolean {
  return EGRESOS.rolesQueEscriben.includes(rol);
}

export function exigirRegistro({ rol }: Llamador): void {
  if (!puedeRegistrar(rol)) throw nuevoError(catalogo.AUT_0009, {});
}

export function actualizado(actor: Actor, en = new Date()) {
  return { actualizadoEn: en, actualizadoPor: actorAJson(actor) };
}

export function creado(actor: Actor, en = new Date()) {
  return {
    ...actualizado(actor, en),
    creadoEn: en,
    creadoPor: actorAJson(actor),
  };
}

export async function auditar(
  tx: BaseBancos,
  actor: Actor,
  entidad: string,
  entidadId: string,
  accion: "crear" | "actualizar" | "eliminar",
  en: Date,
  fotos: {
    readonly antes?: Prisma.InputJsonObject;
    readonly despues?: Prisma.InputJsonObject;
  },
) {
  await tx.auditoria.create({
    data: {
      entidad,
      entidadId,
      accion,
      actor: actorAJson(actor),
      en,
      ...fotos,
    },
  });
}

export async function bloquearCuentas(tx: BaseBancos, ids: readonly string[]) {
  // Es el mismo candado que usan pagos y cobros; el orden es estable al tocar dos cuentas.
  for (const id of [...new Set(ids)].sort()) {
    await tx.$queryRaw`SELECT 1 FROM cuentas WHERE id = ${id}::uuid FOR UPDATE`;
  }
}

export async function cuentaVigente(tx: BaseBancos, id: string) {
  const cuenta = ID_BANCARIO.safeParse(id).success
    ? await tx.cuenta.findFirst({ where: { id, eliminadoEn: null } })
    : null;
  if (cuenta === null)
    throw nuevoError(catalogo.DOM_0009, { entidad: "Cuenta", id });
  return cuenta;
}

export async function cuentaBancaria(tx: BaseBancos, id: string) {
  const cuenta = await cuentaVigente(tx, id);
  if (cuenta.tipo !== "banco")
    throw rechazoDeMensaje("Elegí una cuenta bancaria.");
  return cuenta;
}

export async function vinculacionVigente(
  tx: BaseBancos,
  cuentaId: string | null,
  registro: string,
) {
  if (cuentaId === null) return false;
  return (
    (await tx.conciliacionVinculo.findFirst({
      where: { registro, conciliacion: { cuentaId, eliminadoEn: null } },
      select: { id: true },
    })) !== null
  );
}

export async function cuentaActiva(tx: BaseBancos, id: string) {
  const cuenta = await cuentaVigente(tx, id);
  if (!cuenta.activa) throw rechazoDeMensaje("Elegí una cuenta activa.");
  return cuenta;
}
