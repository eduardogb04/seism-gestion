"use server";

/**
 * Las acciones de la ficha de un camión (R11): corregir una inspección en el
 * lugar y cotizar la renovación de las que están por vencer o vencidas.
 */

import { redirect } from "next/navigation.js";
import { pantallaDeCodigo } from "../../../../casos-uso/sesion/errores.ts";
import * as operaciones from "../../../../server/operaciones/catalogo.ts";
import type { EstadoFormulario } from "../../../_ui/formulario-abm.tsx";
import {
  ejecutarDesdePantalla,
  soloCamposDe,
} from "../../../_ui/operacion-desde-pantalla.ts";
import { volverEnElLugar } from "../../../_ui/volver-en-el-lugar.ts";
import { escritoEn } from "../../_abm/escrito.ts";

const RUTA = "/catalogo/camiones";

/** Cambia la fecha, el resultado y las observaciones de una inspección, en el lugar. */
export async function editarInspeccion(
  camionId: string,
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const op = operaciones.editarInspeccion;
  const resultado = await ejecutarDesdePantalla(op, {
    ...soloCamposDe(op.entrada, escrito),
    id,
  });
  if (!resultado.ok) {
    return resultado.codigo === "ENTRADA"
      ? { escrito, errores: resultado.errores ?? {} }
      : { escrito, errores: {}, error: pantallaDeCodigo(resultado.codigo) };
  }
  await volverEnElLugar(`${RUTA}/${camionId}`);
  return { escrito, errores: {}, hecho: true };
}

/** Crea el servicio de la renovación y sigue en él; si no se pudo, vuelve a la ficha con el error. */
export async function cotizarRenovacionDeCamion(
  camionId: string,
): Promise<void> {
  const resultado = await ejecutarDesdePantalla(
    operaciones.cotizarRenovacionDeCamion,
    { camionId },
  );
  if (!resultado.ok) {
    // La ficha muestra el error de la URL.
    redirect(
      `${RUTA}/${encodeURIComponent(camionId)}?error=${resultado.codigo === "ENTRADA" ? "DOM-0009" : resultado.codigo}`,
    );
  }
  redirect(`/servicios/${encodeURIComponent(resultado.valor.servicioId)}`);
}
