import type { TipoDeLiquidacion } from "../../dominio/sueldos/egresos.ts";

/** La pantalla de Sueldos en un mes y tipo. */
export const rutaDe = (periodo: string, tipo: TipoDeLiquidacion) =>
  `/sueldos?mes=${periodo}&tipo=${tipo}`;
