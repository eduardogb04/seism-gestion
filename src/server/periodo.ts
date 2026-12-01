/**
 * El período de una pantalla (F1): el de la dirección (`?desde=&hasta=`, o el
 * `?mes=` de los enlaces del inicio) o, si no hay, el atajo por defecto de la
 * pantalla, según el mes de hoy en la Argentina.
 */

import { crearRelojSistema } from "../adaptadores/reloj/sistema.ts";
import {
  leerPeriodo,
  type Periodo,
  type PresetDePeriodo,
  periodoDePreset,
  rangoDelPeriodo,
} from "../dominio/compartido/periodo.ts";
import { formatearISO } from "../dominio/compartido/reloj.ts";

export type PeriodoDePantalla = {
  /** El mes de hoy, `AAAA-MM`. */
  readonly hoy: string;
  readonly periodo: Periodo;
  /** El tramo de días `[desde, hasta)`, `AAAA-MM-DD`. */
  readonly rango: { readonly desde: string; readonly hasta: string };
};

export function periodoDePantalla(
  parametros: Readonly<Record<string, unknown>>,
  porDefecto: PresetDePeriodo,
): PeriodoDePantalla {
  const hoy = formatearISO(crearRelojSistema().ahora()).slice(0, 7);
  const { periodo } = leerPeriodo(parametros, periodoDePreset(porDefecto, hoy));
  return { hoy, periodo, rango: rangoDelPeriodo(periodo) };
}
