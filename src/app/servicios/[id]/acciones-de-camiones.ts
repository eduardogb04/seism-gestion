"use server";

/**
 * Las acciones de los camiones del cliente de un servicio (R11): agregar uno
 * del padrón (o dar de alta uno nuevo en la misma fila), cambiar qué
 * inspecciones se le hacen y quitarlo. Las escrituras son las de `acciones.ts`.
 */

import type { ErroresPorCampo } from "../../../casos-uso/abm/abm.ts";
import { CAMIONES } from "../../../casos-uso/abm/camiones.ts";
import { pantallaDeCodigo } from "../../../casos-uso/sesion/errores.ts";
import type { Actor } from "../../../dominio/compartido/actor.ts";
import { armado } from "../../../infraestructura/arranque/armado.ts";
import type { EstadoFormulario } from "../../_ui/formulario-abm.tsx";
import { volverEnElLugar } from "../../_ui/volver-en-el-lugar.ts";
import { conActorDeSesion } from "../../(auth)/sesion-actual.ts";
import { escritoEn } from "../../catalogo/_abm/escrito.ts";
import { panelDeLaEtapaActual } from "./rutas.ts";

type Escritura =
  | { readonly ok: true }
  | { readonly ok: false; readonly errores: ErroresPorCampo };

/** Como `escribir` de `acciones.ts`: el actor sale de la sesión; si sale bien, la pantalla se refresca en el lugar. */
async function escribirCamiones(
  servicioId: string,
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
  await volverEnElLugar(await panelDeLaEtapaActual(`/servicios/${servicioId}`));
  return { escrito, errores: {}, hecho: true };
}

/** Como `enElServicio` de `acciones.ts`: vuelve al panel de la etapa, con el código del error si falló. */
async function enElServicioDeCamiones(
  servicioId: string,
  trabajo: (actor: Actor) => Promise<void>,
): Promise<void> {
  const resultado = await conActorDeSesion(trabajo);
  const ruta = `/servicios/${encodeURIComponent(servicioId)}`;
  await volverEnElLugar(
    await panelDeLaEtapaActual(
      resultado.ok ? ruta : `${ruta}?error=${resultado.codigo}`,
    ),
  );
}

/** El valor del selector que pide dar de alta un camión nuevo. */
const NUEVO = "nuevo";

/** Agrega el camión elegido; con «+ Nuevo camión» lo da de alta antes, con los datos de la fila. */
export async function cargarCamion(
  servicioId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return escribirCamiones(servicioId, formulario, async (actor) => {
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
    return agregado;
  });
}

/** Deja tildadas esas inspecciones en el camión del servicio. */
export async function cambiarInspeccionesDeCamion(
  servicioId: string,
  id: string,
  inspecciones: readonly string[],
): Promise<void> {
  return enElServicioDeCamiones(servicioId, (actor) =>
    armado().camionesDelServicio.cambiarInspecciones(actor, id, inspecciones),
  );
}

/** Quita el camión del servicio (sigue en el padrón del cliente). */
export async function quitarCamion(
  servicioId: string,
  id: string,
): Promise<void> {
  return enElServicioDeCamiones(servicioId, (actor) =>
    armado().camionesDelServicio.quitar(actor, id),
  );
}
