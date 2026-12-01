/**
 * Los recordatorios y reuniones propios del calendario (R15). Se leen y se
 * escriben como la fila de cualquier ABM (con su auditoría); la baja es lógica.
 *
 * Implementado con Prisma en `src/adaptadores/prisma/recordatorios.ts`.
 */

import type { RegistroDe, RepositorioDe } from "./abm.ts";
import type { Rango } from "./tablero.ts";

export type DatosRecordatorio = {
  readonly titulo: string;
  /** `reunion`, `recordatorio`, `llamada` u `otro`. */
  readonly tipo: string;
  /** Un día, `aaaa-mm-dd`: el primero si se repite. */
  readonly fecha: string;
  /** `HH:MM` de Argentina; `null` es todo el día. */
  readonly hora: string | null;
  /** Solo con hora. */
  readonly duracionMinutos: number | null;
  readonly lugar: string | null;
  readonly descripcion: string | null;
  readonly servicioId: string | null;
  readonly clienteId: string | null;
  readonly responsableId: string;
  /** `false`: lo ve solo su responsable. */
  readonly compartido: boolean;
  /** Días antes en que entra en la campana (0 a 30). */
  readonly avisoDias: number;
  /** `no`, `semanal` o `mensual`. */
  readonly repeticion: string;
  /** Un día, `aaaa-mm-dd`, o `null`. */
  readonly repetirHasta: string | null;
  /** Cuándo se tildó como hecho (`aaaa-mm-ddThh:mm:ss.mmm`), o `null`. */
  readonly hechoEn: string | null;
};

export type Recordatorio = RegistroDe<DatosRecordatorio>;

/** Un recordatorio con lo que el calendario muestra de lo vinculado. */
export type RecordatorioConVinculos = {
  readonly registro: Recordatorio;
  readonly servicio: { readonly id: string; readonly codigo: string } | null;
  readonly cliente: { readonly id: string; readonly nombre: string } | null;
};

export type RepositorioRecordatorios = Pick<
  RepositorioDe<DatosRecordatorio>,
  "buscarPorId" | "crear" | "actualizar"
> & {
  /**
   * Los no eliminados que pueden ocurrir en `rango`: los que no se repiten con
   * fecha en él y los que se repiten y empiezan antes de su fin y no terminaron
   * antes de su comienzo. Por fecha.
   */
  posiblesEntre(rango: Rango): Promise<readonly RecordatorioConVinculos[]>;
  /** El no eliminado con ese id, con sus vínculos. */
  conVinculos(id: string): Promise<RecordatorioConVinculos | null>;
};
