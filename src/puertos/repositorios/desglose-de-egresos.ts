/**
 * El repositorio del desglose fiscal de un egreso (B1): neto por alícuota, IVA,
 * percepciones y otros. La fila se lee y se escribe como la de cualquier ABM.
 * Cambiar el desglose es dar de baja las líneas que había y crear las nuevas.
 *
 * Implementado con Prisma en `src/adaptadores/prisma/desglose-de-egresos.ts`.
 */

import type { RegistroDe, RepositorioDe } from "./abm.ts";

export type DatosLineaDeDesglose = {
  readonly egresoId: string;
  /** Un concepto de `src/dominio/egresos/desglose.ts`. */
  readonly concepto: string;
  /** Solo en la percepción de Ingresos Brutos. */
  readonly jurisdiccion: string | null;
  /** En la moneda del egreso. */
  readonly importeCentavos: bigint;
};

export type LineaDeDesglose = RegistroDe<DatosLineaDeDesglose>;

export type RepositorioDesgloseDeEgresos = Pick<
  RepositorioDe<DatosLineaDeDesglose>,
  "buscarPorId" | "crear" | "actualizar"
> & {
  /** Las líneas vigentes de esos egresos, en el orden en que se cargaron. */
  listarDe(egresoIds: readonly string[]): Promise<readonly LineaDeDesglose[]>;
  /** Cuáles de esos egresos tienen al menos una línea de desglose vigente. */
  conDesglose(egresoIds: readonly string[]): Promise<ReadonlySet<string>>;
};
