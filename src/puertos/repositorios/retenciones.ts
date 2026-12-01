/**
 * El repositorio de las retenciones de un cobro (B1): por tipo y con su
 * certificado. La fila se lee y se escribe como la de cualquier ABM. Están en
 * la moneda de la factura; `cobros.retencion_centavos` es su suma.
 *
 * Implementado con Prisma en `src/adaptadores/prisma/retenciones.ts`.
 */

import type { RegistroDe, RepositorioDe } from "./abm.ts";

export type DatosRetencion = {
  readonly cobroId: string;
  /** `iva`, `ganancias`, `iibb`, `suss` u `otra`. */
  readonly tipo: string;
  /** Solo en Ingresos Brutos. */
  readonly jurisdiccion: string | null;
  readonly importeCentavos: bigint;
  readonly certificadoNumero: string | null;
  /** Un día, `aaaa-mm-dd`. */
  readonly fecha: string;
  /** El PDF del certificado. */
  readonly documentoId: string | null;
};

export type Retencion = RegistroDe<DatosRetencion>;

export type RepositorioRetenciones = Pick<
  RepositorioDe<DatosRetencion>,
  "buscarPorId" | "crear" | "actualizar"
> & {
  /** Las no anuladas de esos cobros, en el orden en que se cargaron. */
  listarDe(cobroIds: readonly string[]): Promise<readonly Retencion[]>;
};
