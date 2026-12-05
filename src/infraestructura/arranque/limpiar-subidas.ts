/**
 * El armado de la limpieza de subidas en dos pasos (O4) para el worker: con el
 * entorno ya validado arma la base y el almacén, limpia y cierra la conexión.
 */

import { crearClientePrisma } from "../../adaptadores/prisma/cliente.ts";
import { limpiarSubidasVencidas } from "../../server/subidas-limpieza.ts";
import { exigirEntornoValido } from "../entorno.ts";
import { crearAlmacenDocumentos } from "./almacen.ts";

/** Marca vencidas las subidas viejas y borra sus archivos; dice cuántas fueron. */
export async function limpiarSubidasAhora(): Promise<number> {
  const entorno = exigirEntornoValido("la limpieza de subidas");
  const prisma = crearClientePrisma(entorno.DATABASE_URL);
  try {
    return await limpiarSubidasVencidas(
      prisma,
      crearAlmacenDocumentos(entorno),
      new Date(),
    );
  } finally {
    await prisma.$disconnect();
  }
}
