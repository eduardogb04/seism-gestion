/**
 * La limpieza de subidas en dos pasos (O4). Vive aparte de `subidas.ts` para
 * que el worker no arrastre la app entera (como `reportes-limpieza.ts`).
 */

import type { PrismaClient } from "../adaptadores/prisma/generado/client.ts";
import {
  type AlmacenDocumentos,
  referenciaDesde,
} from "../puertos/almacen-documentos.ts";
import { MINUTOS_DE_GRACIA } from "./subidas-nucleo.ts";

const MINUTO = 60_000;

/** Marca vencidas y borra del almacén las pendientes/recibidas que vencieron hace más de 1 h. */
export async function limpiarSubidasVencidas(
  prisma: PrismaClient,
  almacen: AlmacenDocumentos,
  ahora: Date,
): Promise<number> {
  const viejas = await prisma.subida.findMany({
    where: {
      estado: { in: ["pendiente", "recibida"] },
      expiraEn: { lt: new Date(ahora.getTime() - MINUTOS_DE_GRACIA * MINUTO) },
    },
    select: { id: true, referencia: true },
  });
  for (const vieja of viejas) {
    if (vieja.referencia !== null) {
      await almacen.retirar(referenciaDesde(vieja.referencia));
    }
    await prisma.subida.update({
      where: { id: vieja.id },
      data: { estado: "vencida", referencia: null },
    });
  }
  return viejas.length;
}
