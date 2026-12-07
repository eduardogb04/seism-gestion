import { z } from "zod";
import { leerProyeccion, MONEDA_DE_PROYECCION } from "../proyeccion/lectura.ts";
import { definirOperacion } from "./operacion.ts";

export const verProyeccion = definirOperacion({
  nombre: "proyeccion.ver",
  descripcion:
    "Muestra la proyección de caja para las próximas 13 semanas en ARS (por defecto) o USD. Incluye saldo de hoy, entradas, salidas, neto, saldo al cierre y el detalle con sus avisos. Los importes se expresan en centavos de la moneda elegida.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object({ moneda: MONEDA_DE_PROYECCION }).strict(),
  async ejecutar(_llamador, { moneda }) {
    return leerProyeccion(moneda);
  },
});
