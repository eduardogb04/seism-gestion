/** Con cuántos días de anticipación avisa un reloj de inspección: la clave del calendario, o 30. */

import { DIAS_DE_AVISO_DE_RELOJ } from "../../dominio/camiones/relojes.ts";
import type { LectorConfiguracion } from "../../puertos/repositorios/configuracion.ts";

const CLAVE_DIAS_DE_AVISO = "calendario.dias_de_aviso";

export async function diasDeAvisoDeReloj(
  configuracion: LectorConfiguracion,
): Promise<number> {
  const dias = Number(await configuracion.leer(CLAVE_DIAS_DE_AVISO));
  return Number.isInteger(dias) && dias >= 1 && dias <= 365
    ? dias
    : DIAS_DE_AVISO_DE_RELOJ;
}
