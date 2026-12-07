import type { Actor } from "../../dominio/compartido/actor.ts";
import {
  periodosDelAnio,
  vencimientoPorDefecto,
} from "../../dominio/impuestos/obligaciones.ts";
import { actorAJson } from "./conversiones.ts";
import type { PrismaClient } from "./generado/client.ts";

const PADRON = [
  { nombre: "IVA", tipo: "iva", periodicidad: "mensual" },
  {
    nombre: "IIBB Convenio Multilateral",
    tipo: "iibb",
    periodicidad: "mensual",
  },
  { nombre: "F.931 cargas sociales", tipo: "f931", periodicidad: "mensual" },
  {
    nombre: "Anticipos de Ganancias",
    tipo: "ganancias_anticipo",
    periodicidad: "mensual",
  },
  { nombre: "Ganancias DDJJ", tipo: "ganancias_ddjj", periodicidad: "anual" },
];

export function sembrarPadronDeObligaciones(
  prisma: PrismaClient,
  actor: Actor,
  ahora: Date,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`LOCK TABLE obligaciones IN SHARE ROW EXCLUSIVE MODE`;
    if ((await tx.obligacion.count()) !== 0) return;
    await tx.obligacion.createMany({
      data: PADRON.map((datos) => ({
        ...datos,
        ...auditoriaDeAlta(actor, ahora),
      })),
    });
  });
}

export function auditoriaDeAlta(actor: Actor, ahora: Date) {
  return {
    creadoEn: ahora,
    creadoPor: actorAJson(actor),
    ...auditoriaDeCambio(actor, ahora),
  };
}

export function auditoriaDeCambio(actor: Actor, ahora: Date) {
  return { actualizadoEn: ahora, actualizadoPor: actorAJson(actor) };
}

export function generarVencimientosFiscales(
  actor: Actor,
  prisma: Pick<PrismaClient, "obligacion" | "obligacionVencimiento">,
  ahora: Date,
  alcance: { readonly periodo: string } | { readonly anio: number },
) {
  // Con «anio»: los próximos 12 meses desde hoy (hora argentina). Nunca crea
  // vencimientos ya pasados: llenarían la campana de vencidos falsos.
  const hoy = new Date(ahora.getTime() - 3 * 3_600_000)
    .toISOString()
    .slice(0, 10);
  const enUnAnio = `${Number(hoy.slice(0, 4)) + 1}${hoy.slice(4)}`;
  return prisma.obligacion
    .findMany({ where: { activa: true, dia: { not: null } } })
    .then(async (reglas) => {
      const datos = reglas.flatMap((obligacion) => {
        const periodos =
          "periodo" in alcance
            ? [alcance.periodo]
            : [
                ...periodosDelAnio(alcance.anio, obligacion.periodicidad),
                ...periodosDelAnio(alcance.anio + 1, obligacion.periodicidad),
              ];
        return periodos.flatMap((periodo) => {
          const vencimiento = vencimientoPorDefecto(obligacion, periodo);
          const fuera =
            "anio" in alcance &&
            vencimiento !== null &&
            (vencimiento < hoy || vencimiento > enUnAnio);
          return vencimiento === null || fuera
            ? []
            : [
                {
                  obligacionId: obligacion.id,
                  periodo,
                  fecha: new Date(`${vencimiento}T00:00:00Z`),
                  ...auditoriaDeAlta(actor, ahora),
                },
              ];
        });
      });
      return prisma.obligacionVencimiento.createMany({
        data: datos,
        skipDuplicates: true,
      });
    });
}

export function leerVencimientosFiscales(
  prisma: PrismaClient,
  { desde, hasta }: { readonly desde: string; readonly hasta: string },
) {
  return prisma.obligacionVencimiento.findMany({
    where: {
      pagadoEn: null,
      fecha: {
        gte: new Date(`${desde}T00:00:00Z`),
        lt: new Date(`${hasta}T00:00:00Z`),
      },
    },
    include: { obligacion: { select: { nombre: true } } },
  });
}
