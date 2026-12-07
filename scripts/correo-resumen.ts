/** `npm run correo:resumen`: corre a mano el resumen diario por mail (con `CORREO=doble` no sale nada a la red). */
import { correrResumenDiarioAhora } from "../src/infraestructura/arranque/correo-resumen.ts";

await correrResumenDiarioAhora();
process.exit(0);
