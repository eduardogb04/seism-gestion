"use server";

/**
 * Las acciones de la ficha de un camión (R11): corregir una inspección en el
 * lugar y cotizar la renovación de las que están por vencer o vencidas.
 */

import { redirect } from "next/navigation.js";
import type { ErroresPorCampo } from "../../../../casos-uso/abm/abm.ts";
import { pantallaDeCodigo } from "../../../../casos-uso/sesion/errores.ts";
import type { Actor } from "../../../../dominio/compartido/actor.ts";
import { armado } from "../../../../infraestructura/arranque/armado.ts";
import type { EstadoFormulario } from "../../../_ui/formulario-abm.tsx";
import { volverEnElLugar } from "../../../_ui/volver-en-el-lugar.ts";
import { conActorDeSesion } from "../../../(auth)/sesion-actual.ts";
import { escritoEn } from "../../_abm/escrito.ts";

const RUTA = "/catalogo/camiones";

type Escritura =
  | { readonly ok: true; readonly ruta: string }
  | { readonly ok: false; readonly errores: ErroresPorCampo };

/** Como `escribir` de `servicios/acciones.ts`: el actor sale de la sesión; si sale bien, la ficha se refresca en el lugar. */
async function escribirInspeccion(
  formulario: FormData,
  trabajo: (actor: Actor) => Promise<Escritura>,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const resultado = await conActorDeSesion(trabajo);
  if (!resultado.ok) {
    return { escrito, errores: {}, error: pantallaDeCodigo(resultado.codigo) };
  }
  if (!resultado.valor.ok) {
    return { escrito, errores: resultado.valor.errores };
  }
  await volverEnElLugar(resultado.valor.ruta);
  return { escrito, errores: {}, hecho: true };
}

/** Cambia la fecha, el resultado y las observaciones de una inspección, en el lugar. */
export async function editarInspeccion(
  camionId: string,
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return escribirInspeccion(formulario, async (actor) => {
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
