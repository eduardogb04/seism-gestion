"use server";

/**
 * Las acciones de los camiones del cliente de un servicio (R11): agregar uno
 * del padrón (o dar de alta uno nuevo en la misma fila), cambiar qué
 * inspecciones se le hacen y quitarlo. Cada una pasa por su operación del
 * registro (`servicios.cargar_camion`, `…cambiar_inspecciones_de_camion`,
 * `…quitar_camion`).
 */

import { pantallaDeCodigo } from "../../../casos-uso/sesion/errores.ts";
import type { ResultadoDeOperacion } from "../../../server/operaciones/ejecutar.ts";
import * as operaciones from "../../../server/operaciones/servicios.ts";
import type { EstadoFormulario } from "../../_ui/formulario-abm.tsx";
import {
  ejecutarDesdePantalla,
  soloCamposDe,
} from "../../_ui/operacion-desde-pantalla.ts";
import { volverEnElLugar } from "../../_ui/volver-en-el-lugar.ts";
import { escritoEn } from "../../catalogo/_abm/escrito.ts";
import { panelDeLaEtapaActual } from "./rutas.ts";

/** Cierra una acción de formulario: errores en el campo, error de pantalla o refresco en el lugar. */
async function terminarCamiones(
  servicioId: string,
  escrito: Record<string, string>,
  resultado: ResultadoDeOperacion<unknown>,
): Promise<EstadoFormulario> {
  if (!resultado.ok) {
    return resultado.codigo === "ENTRADA"
      ? { escrito, errores: resultado.errores ?? {} }
      : { escrito, errores: {}, error: pantallaDeCodigo(resultado.codigo) };
  }
  await volverEnElLugar(await panelDeLaEtapaActual(`/servicios/${servicioId}`));
  return { escrito, errores: {}, hecho: true };
}

/** Vuelve al panel de la etapa, con el código del error si falló (un rechazo de campos no se avisaba: se ignora, como antes). */
async function enElServicioDeCamiones(
  servicioId: string,
  resultado: ResultadoDeOperacion<unknown>,
): Promise<void> {
  const ruta = `/servicios/${encodeURIComponent(servicioId)}`;
  await volverEnElLugar(
    await panelDeLaEtapaActual(
      resultado.ok || resultado.codigo === "ENTRADA"
        ? ruta
        : `${ruta}?error=${resultado.codigo}`,
    ),
  );
}

/** Agrega el camión elegido; con «+ Nuevo camión» lo da de alta antes, con los datos de la fila. */
export async function cargarCamion(
  servicioId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const op = operaciones.cargarCamion;
  return terminarCamiones(
    servicioId,
    escrito,
    await ejecutarDesdePantalla(op, {
      ...soloCamposDe(op.entrada, escrito),
      servicioId,
    }),
  );
}

/** Deja tildadas esas inspecciones en el camión del servicio. */
export async function cambiarInspeccionesDeCamion(
  servicioId: string,
  id: string,
  inspecciones: readonly string[],
): Promise<void> {
  return enElServicioDeCamiones(
    servicioId,
    await ejecutarDesdePantalla(operaciones.cambiarInspeccionesDeCamion, {
      camionDelServicioId: id,
      inspecciones,
    }),
  );
}

/** Quita el camión del servicio (sigue en el padrón del cliente). */
export async function quitarCamion(
  servicioId: string,
  id: string,
): Promise<void> {
  return enElServicioDeCamiones(
    servicioId,
    await ejecutarDesdePantalla(operaciones.quitarCamion, {
      camionDelServicioId: id,
    }),
  );
}
