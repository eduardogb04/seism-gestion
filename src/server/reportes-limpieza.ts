/**
 * La limpieza de reportes (R16): los descartados con más de 45 días se dan de
 * baja y se borra su captura del almacén. La corre el worker una vez por día.
 * Vive aparte de `reportes.ts` para que el worker no arrastre la app entera.
 */

import { randomUUID } from "node:crypto";
import type { PrismaClient } from "../adaptadores/prisma/generado/client.ts";
import { corteDeDescartados } from "../dominio/reportes/reportes.ts";
import type { AlmacenDocumentos } from "../puertos/almacen-documentos.ts";
import { referenciaDesde } from "../puertos/almacen-documentos.ts";

const ACTOR = { tipo: "sistema", proceso: "borrar-reportes" } as const;

/** Da de baja los descartados viejos y borra sus capturas; dice cuántos fueron. */
export async function borrarDescartadosViejos(
  prisma: PrismaClient,
  almacen: AlmacenDocumentos,
  ahora: Date,
): Promise<number> {
  const viejos = await prisma.reporte.findMany({
    where: {
      estado: "descartado",
      eliminadoEn: null,
      estadoEn: { lt: new Date(corteDeDescartados(ahora.getTime())) },
    },
    include: { captura: true },
  });
  for (const reporte of viejos) {
    await prisma.$transaction(async (tx) => {
      await tx.reporte.update({
        where: { id: reporte.id },
        data: { eliminadoEn: ahora, eliminadoPor: ACTOR },
      });
      if (reporte.captura !== null && reporte.captura.eliminadoEn === null) {
        await tx.documento.update({
          where: { id: reporte.captura.id },
          data: { eliminadoEn: ahora, eliminadoPor: ACTOR },
        });
      }
      await tx.auditoria.create({
        data: {
          id: randomUUID(),
          entidad: "Reporte",
          entidadId: reporte.id,
          accion: "eliminar",
          antes: { estado: reporte.estado },
          actor: ACTOR,
          en: ahora,
        },
      });
    });
    if (reporte.captura !== null) {
      await almacen.retirar(referenciaDesde(reporte.captura.referencia));
    }
  }
  return viejos.length;
}
