/**
 * El armado de la limpieza de reportes (R16) para el worker: con el entorno ya
 * validado arma la base y el almacén, borra y cierra la conexión.
 */

import { crearClientePrisma } from "../../adaptadores/prisma/cliente.ts";
import { borrarDescartadosViejos } from "../../server/reportes-limpieza.ts";
import { exigirEntornoValido } from "../entorno.ts";
import { crearAlmacenDocumentos } from "./almacen.ts";

/** Borra los descartados viejos y sus capturas; dice cuántos fueron. */
export async function borrarReportesDescartadosAhora(): Promise<number> {
  const entorno = exigirEntornoValido("el borrado de reportes");
  const prisma = crearClientePrisma(entorno.DATABASE_URL);
  try {
    return await borrarDescartadosViejos(
      prisma,
      crearAlmacenDocumentos(entorno),
      new Date(),
    );
  } finally {
    await prisma.$disconnect();
  }
}
