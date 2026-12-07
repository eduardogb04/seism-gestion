/** El job del resumen diario por mail (M1): corre `enviarResumenesDiarios` y cuenta lo hecho en el log. */

import { log } from "../log.ts";

export async function correrResumenDiarioAhora(): Promise<void> {
  const { enviarResumenesDiarios } = await import("../../server/correo.ts");
  const r = await enviarResumenesDiarios();
  log.info(r, "resumen diario por mail");
}
