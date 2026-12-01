/**
 * `RepositorioDesgloseDeEgresos` con Prisma (B1): la fila se lee y se escribe
 * con lo mismo que la de un ABM (`crearEscrituraPrisma`, con su auditoría).
 */

import type {
  DatosLineaDeDesglose,
  RepositorioDesgloseDeEgresos,
} from "../../puertos/repositorios/desglose-de-egresos.ts";
import { crearEscrituraPrisma, desdeFila } from "./abm/repositorio.ts";
import type { EgresoImporte as FilaLinea, Prisma } from "./generado/client.ts";

type DatosDeFila = Omit<
  FilaLinea,
  | "id"
  | "creadoEn"
  | "creadoPor"
  | "actualizadoEn"
  | "actualizadoPor"
  | "eliminadoEn"
  | "eliminadoPor"
>;

const paso = {
  aDatos: (fila: DatosDeFila): DatosLineaDeDesglose => fila,
  aFila: (datos: DatosLineaDeDesglose): DatosDeFila => datos,
};

/** Un `RepositorioDesgloseDeEgresos` en la transacción de `cliente`. */
export function crearRepositorioDesgloseDeEgresosPrisma(
  cliente: Prisma.TransactionClient,
): RepositorioDesgloseDeEgresos {
  return {
    ...crearEscrituraPrisma<FilaLinea, DatosLineaDeDesglose>(
      cliente,
      "EgresoImporte",
      cliente.egresoImporte,
      paso,
    ),

    async listarDe(egresoIds) {
      const filas = await cliente.egresoImporte.findMany({
        where: { egresoId: { in: [...egresoIds] }, eliminadoEn: null },
        orderBy: [{ creadoEn: "asc" }, { id: "asc" }],
      });
      return filas.map((fila) => desdeFila(fila, paso));
    },

    async conDesglose(egresoIds) {
      const filas = await cliente.egresoImporte.findMany({
        where: { egresoId: { in: [...egresoIds] }, eliminadoEn: null },
        select: { egresoId: true },
        distinct: ["egresoId"],
      });
      return new Set(filas.map(({ egresoId }) => egresoId));
    },
  };
}
