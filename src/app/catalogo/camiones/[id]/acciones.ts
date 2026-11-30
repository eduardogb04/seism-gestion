"use server";

/**
 * Las acciones de la ficha de un camión (R11): corregir una inspección en el
 * lugar y cotizar la renovación de las que están por vencer o vencidas.
 */

import { redirect } from "next/navigation.js";
import { armado } from "../../../../infraestructura/arranque/armado.ts";
import type { EstadoFormulario } from "../../../_ui/formulario-abm.tsx";
import { conActorDeSesion } from "../../../(auth)/sesion-actual.ts";
import { escribir } from "../../../servicios/acciones.ts";
import { escritoEn } from "../../_abm/escrito.ts";

const RUTA = "/catalogo/camiones";

/** Cambia la fecha, el resultado y las observaciones de una inspección, en el lugar. */
export async function editarInspeccion(
  camionId: string,
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return escribir(formulario, async (actor) => {
    const guardada = await armado().inspecciones.guardar(
      actor,
      id,
      escritoEn(formulario),
    );
    return guardada.ok ? { ok: true, ruta: `${RUTA}/${camionId}` } : guardada;
  });
}

/** Crea el servicio de la renovación y sigue en él; si no se pudo, vuelve a la ficha con el error. */
export async function cotizarRenovacionDeCamion(
  camionId: string,
): Promise<void> {
  const resultado = await conActorDeSesion((actor) =>
    armado().inspecciones.cotizarRenovacion(actor, camionId),
  );
  if (!resultado.ok) {
    // La ficha muestra el error de la URL.
    redirect(
      `${RUTA}/${encodeURIComponent(camionId)}?error=${resultado.codigo}`,
    );
  }
  redirect(`/servicios/${encodeURIComponent(resultado.valor.servicioId)}`);
}
