/** Lectura del Inicio (`/`): lo que muestra la pantalla de entrada. */

import { z } from "zod";
import { armado } from "../../infraestructura/arranque/armado.ts";
import { generarPendientes } from "../gastos-recurrentes.ts";
import { embudo } from "../inicio.ts";
import { jsonPlano, PARAMETROS_DE_PERIODO, sinAusentes } from "./ayudas.ts";
import { definirOperacion, type Operacion } from "./operacion.ts";

export const resumenDeInicio = definirOperacion({
  nombre: "inicio.resumen",
  descripcion:
    "Muestra lo que hay en el Inicio: el tablero del mes (plata pendiente y números del período), los avisos del calendario de la persona y el embudo de servicios por etapa con los que están quietos. Genera antes los egresos de los gastos recurrentes que ya tocan.",
  tipo: "lectura",
  usaIa: false,
  entrada: z
    .object({ ...PARAMETROS_DE_PERIODO, moneda: z.string().max(10).optional() })
    .strict(),
  async ejecutar({ actor, rol }, entrada) {
    await generarPendientes();
    const [tablero, avisos, datosDelEmbudo] = await Promise.all([
      armado().tablero.tablero(sinAusentes(entrada)),
      armado().calendario.avisos({ id: actor.usuarioId, rol }),
      embudo(),
    ]);
    return jsonPlano({ tablero, avisos, embudo: datosDelEmbudo });
  },
});

export const OPERACIONES_DE_INICIO: readonly Operacion[] = [resumenDeInicio];
