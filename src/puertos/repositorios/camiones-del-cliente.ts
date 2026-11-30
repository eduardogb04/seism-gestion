/**
 * Los camiones de un servicio y las inspecciones de un camión (R11). Los dos se
 * leen y se escriben como la fila de cualquier ABM (con su auditoría); la baja
 * es lógica.
 *
 * Implementados con Prisma en `src/adaptadores/prisma/camiones-del-cliente.ts`.
 */

import type { RegistroDe, RepositorioDe } from "./abm.ts";

export type DatosServicioCamion = {
  readonly servicioId: string;
  readonly camionId: string;
  /** Subconjunto de `visual_externa`, `visual_interna`, `estanqueidad` y `espesores`. */
  readonly inspecciones: readonly string[];
};

export type ServicioCamion = RegistroDe<DatosServicioCamion>;

export type RepositorioServiciosCamiones = Pick<
  RepositorioDe<DatosServicioCamion>,
  "buscarPorId" | "crear" | "actualizar"
> & {
  /** Los no eliminados de un servicio, del más viejo al más nuevo. */
  listarDe(servicioId: string): Promise<readonly ServicioCamion[]>;
  /** El servicio más nuevo en el que se cargó el camión, si hubo alguno. */
  ultimoServicioDe(camionId: string): Promise<string | null>;
};

export type DatosInspeccion = {
  readonly camionId: string;
  /** `visual_externa`, `visual_interna`, `estanqueidad` o `espesores`. */
  readonly tipo: string;
  /** Un día, `aaaa-mm-dd`. */
  readonly fecha: string;
  readonly servicioId: string | null;
  /** `aprobado` u `observado`. */
  readonly resultado: string;
  readonly observaciones: string | null;
};

export type Inspeccion = RegistroDe<DatosInspeccion>;

/** La inspección más nueva de un tipo de un camión, con lo que el calendario muestra. */
export type UltimaInspeccion = {
  readonly camionId: string;
  readonly patente: string;
  readonly clienteNombre: string;
  readonly tipo: string;
  /** Un día, `aaaa-mm-dd`. */
  readonly fecha: string;
};

export type RepositorioInspecciones = Pick<
  RepositorioDe<DatosInspeccion>,
  "buscarPorId" | "crear" | "actualizar"
> & {
  /** Las no eliminadas de un camión, de la más nueva a la más vieja. */
  listarDe(camionId: string): Promise<readonly Inspeccion[]>;
  /** De cada camión vigente y cada tipo, la inspección de fecha mayor. */
  ultimasPorCamionYTipo(): Promise<readonly UltimaInspeccion[]>;
};
