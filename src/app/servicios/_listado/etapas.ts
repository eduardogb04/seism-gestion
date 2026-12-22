import {
  ETAPAS_DE_SALIDA,
  ETAPAS_VIVAS,
  esViva,
} from "../../../casos-uso/compartido/para-pantallas.ts";

export { ETAPAS_VIVAS, esViva };

/** Plegadas a la derecha del tablero: el final feliz y las salidas. */
export const ETAPAS_PLEGADAS = ["cerrado", ...ETAPAS_DE_SALIDA] as const;
