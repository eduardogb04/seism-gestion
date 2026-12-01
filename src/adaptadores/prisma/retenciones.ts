/**
 * `RepositorioRetenciones` con Prisma (B1): la fila se lee y se escribe con lo
 * mismo que la de un ABM (`crearEscrituraPrisma`, con su auditoría).
 */

import type {
  DatosRetencion,
  RepositorioRetenciones,
} from "../../puertos/repositorios/retenciones.ts";
import { aDia, deDia } from "./abm/egresos.ts";
import { crearEscrituraPrisma, desdeFila } from "./abm/repositorio.ts";
import type {
  CobroRetencion as FilaRetencion,
  Prisma,
} from "./generado/client.ts";

type DatosDeFila = Omit<
  FilaRetencion,
  | "id"
  | "creadoEn"
  | "creadoPor"
  | "actualizadoEn"
  | "actualizadoPor"
  | "eliminadoEn"
  | "eliminadoPor"
>;

const paso = {
  aDatos({ fecha, ...resto }: DatosDeFila): DatosRetencion {
    return { ...resto, fecha: aDia(fecha) };
  },
  aFila({ fecha, ...resto }: DatosRetencion): DatosDeFila {
    return { ...resto, fecha: deDia(fecha) };
  },
};

/** Un `RepositorioRetenciones` en la transacción de `cliente`. */
export function crearRepositorioRetencionesPrisma(
  cliente: Prisma.TransactionClient,
): RepositorioRetenciones {
  return {
    ...crearEscrituraPrisma<FilaRetencion, DatosRetencion>(
      cliente,
      "CobroRetencion",
      cliente.cobroRetencion,
      paso,
    ),

    async listarDe(cobroIds) {
      const filas = await cliente.cobroRetencion.findMany({
        where: { cobroId: { in: [...cobroIds] }, eliminadoEn: null },
        orderBy: [{ creadoEn: "asc" }, { id: "asc" }],
      });
      return filas.map((fila) => desdeFila(fila, paso));
    },
  };
}
