"use server";

/**
 * Las acciones de los camiones del cliente de un servicio (R11): agregar uno
 * del padrón (o dar de alta uno nuevo en la misma fila), cambiar qué
 * inspecciones se le hacen y quitarlo. Las escrituras son las de `acciones.ts`.
 */

import { CAMIONES } from "../../../casos-uso/abm/camiones.ts";
import { armado } from "../../../infraestructura/arranque/armado.ts";
import type { EstadoFormulario } from "../../_ui/formulario-abm.tsx";
import { escritoEn } from "../../catalogo/_abm/escrito.ts";
import { enElServicio, escribir } from "../acciones.ts";

/** El valor del selector que pide dar de alta un camión nuevo. */
const NUEVO = "nuevo";

/** Agrega el camión elegido; con «+ Nuevo camión» lo da de alta antes, con los datos de la fila. */
export async function cargarCamion(
  servicioId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return escribir(formulario, async (actor) => {
    const { camionId = "", ...datos } = escritoEn(formulario);
    let elegido = camionId;
    if (camionId === NUEVO) {
      const { clienteId, editable } =
        await armado().camionesDelServicio.ver(servicioId);
      // Fuera de etapa no se da de alta nada: agregar rechaza con su error.
      if (editable) {
        const creado = await armado().abm.crear(actor, CAMIONES, {
          ...datos,
          clienteId,
        });
        if (!creado.ok) {
          return creado;
        }
        elegido = creado.registro.valor.id;
      }
    }
    const agregado = await armado().camionesDelServicio.agregar(
      actor,
      servicioId,
      elegido,
    );
    return agregado.ok
      ? { ok: true, ruta: `/servicios/${servicioId}` }
      : agregado;
  });
}

/** Deja tildadas esas inspecciones en el camión del servicio. */
export async function cambiarInspeccionesDeCamion(
  servicioId: string,
  id: string,
  inspecciones: readonly string[],
): Promise<void> {
  return enElServicio(servicioId, (actor) =>
    armado().camionesDelServicio.cambiarInspecciones(actor, id, inspecciones),
  );
}

/** Quita el camión del servicio (sigue en el padrón del cliente). */
export async function quitarCamion(
  servicioId: string,
  id: string,
): Promise<void> {
  return enElServicio(servicioId, (actor) =>
    armado().camionesDelServicio.quitar(actor, id),
  );
}
