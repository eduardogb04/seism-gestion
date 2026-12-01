"use server";

/**
 * Las acciones de escritura de los recordatorios y reuniones del calendario
 * (R15). El `Actor` sale solo de la sesión; si esa persona puede cambiar el
 * recordatorio lo decide el caso de uso. Las del formulario (crear, editar)
 * devuelven su estado; las demás vuelven a la pantalla en el lugar o, si
 * rechazan, con el código del error en la URL.
 */

import { redirect } from "next/navigation.js";
import type { Escrito } from "../../casos-uso/abm/definicion.ts";
import { pantallaDeCodigo } from "../../casos-uso/sesion/errores.ts";
import type { Actor } from "../../dominio/compartido/actor.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import type { EstadoFormulario } from "../_ui/formulario-abm.tsx";
import { volverEnElLugar } from "../_ui/volver-en-el-lugar.ts";
import { conActorDeSesion } from "../(auth)/sesion-actual.ts";
import { escritoEn } from "../catalogo/_abm/escrito.ts";

/** Solo se vuelve al calendario: la ruta llega de la pantalla, no se confía en ella. */
const RUTA_DEL_CALENDARIO = /^\/calendario(?:\?[^#]*)?$/;
const segura = (ruta: string): string =>
  RUTA_DEL_CALENDARIO.test(ruta) ? ruta : "/calendario";

type Escritura = ReturnType<
  ReturnType<typeof armado>["recordatorios"]["crear"]
>;

async function escribir(
  formulario: FormData,
  ruta: string,
  trabajo: (actor: Actor, escrito: Escrito) => Escritura,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const resultado = await conActorDeSesion((actor) => trabajo(actor, escrito));
  if (!resultado.ok) {
    return { escrito, errores: {}, error: pantallaDeCodigo(resultado.codigo) };
  }
  const escritura = await resultado.valor;
  if (!escritura.ok) {
    return { escrito, errores: escritura.errores };
  }
  await volverEnElLugar(segura(ruta));
  return { escrito, errores: {}, hecho: true };
}

/** `ruta` es la pantalla a la que se vuelve: el calendario con su estado, sin la ventana. */
export async function crearRecordatorio(
  ruta: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return escribir(formulario, ruta, (actor, escrito) =>
    armado().recordatorios.crear(actor, escrito),
  );
}

export async function editarRecordatorio(
  id: string,
  ruta: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return escribir(formulario, ruta, (actor, escrito) =>
    armado().recordatorios.editar(actor, id, escrito),
  );
}

function conError(ruta: string, codigo: string): string {
  const destino = segura(ruta);
  return `${destino}${destino.includes("?") ? "&" : "?"}error=${codigo}`;
}

/** Una acción sin formulario: vuelve a `ruta` en el lugar, o a `ruta` con el código si la rechazan. */
async function enElRecordatorio(
  ruta: string,
  trabajo: (actor: Actor) => Promise<void>,
): Promise<void> {
  const resultado = await conActorDeSesion(trabajo);
  if (resultado.ok) {
    await volverEnElLugar(segura(ruta), { conParametros: true });
    return;
  }
  redirect(conError(ruta, resultado.codigo));
}

export async function marcarRecordatorioHecho(
  id: string,
  hecho: boolean,
  ruta: string,
): Promise<void> {
  return enElRecordatorio(ruta, (actor) =>
    armado().recordatorios.marcarHecho(actor, id, hecho),
  );
}

export async function terminarRepeticionDeRecordatorio(
  id: string,
  ruta: string,
): Promise<void> {
  return enElRecordatorio(ruta, (actor) =>
    armado().recordatorios.terminarRepeticion(actor, id),
  );
}

/** Al borrar se sale de la ventana: `rutaAlCerrar` es el calendario sin ella. */
export async function borrarRecordatorio(
  id: string,
  rutaAlCerrar: string,
): Promise<void> {
  const resultado = await conActorDeSesion((actor) =>
    armado().recordatorios.borrar(actor, id),
  );
  redirect(
    resultado.ok
      ? segura(rutaAlCerrar)
      : conError(rutaAlCerrar, resultado.codigo),
  );
}
