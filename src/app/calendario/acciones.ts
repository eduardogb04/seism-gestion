"use server";

/**
 * Las acciones de escritura de los recordatorios y reuniones del calendario
 * (R15). Todas pasan por el registro de operaciones (`ejecutarDesdePantalla`):
 * el `Actor` sale solo de la sesión; si esa persona puede cambiar el
 * recordatorio lo decide el caso de uso. Las del formulario (crear, editar)
 * devuelven su estado; las demás vuelven a la pantalla en el lugar o, si
 * rechazan, con el código del error en la URL.
 */

import { redirect } from "next/navigation.js";
import { pantallaDeCodigo } from "../../casos-uso/sesion/errores.ts";
import * as operaciones from "../../server/operaciones/calendario.ts";
import type { EstadoFormulario } from "../_ui/formulario-abm.tsx";
import {
  ejecutarDesdePantalla,
  soloCamposDe,
} from "../_ui/operacion-desde-pantalla.ts";
import { volverEnElLugar } from "../_ui/volver-en-el-lugar.ts";
import { escritoEn } from "../catalogo/_abm/escrito.ts";

/** Solo se vuelve al calendario: la ruta llega de la pantalla, no se confía en ella. */
const RUTA_DEL_CALENDARIO = /^\/calendario(?:\?[^#]*)?$/;
const segura = (ruta: string): string =>
  RUTA_DEL_CALENDARIO.test(ruta) ? ruta : "/calendario";

type Salida =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly codigo: string;
      readonly errores?: Readonly<Record<string, string>>;
    };

async function terminar(
  escrito: Record<string, string>,
  ruta: string,
  resultado: Salida,
): Promise<EstadoFormulario> {
  if (!resultado.ok) {
    return resultado.codigo === "ENTRADA"
      ? { escrito, errores: resultado.errores ?? {} }
      : { escrito, errores: {}, error: pantallaDeCodigo(resultado.codigo) };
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
  const escrito = escritoEn(formulario);
  const op = operaciones.crearRecordatorio;
  return terminar(
    escrito,
    ruta,
    await ejecutarDesdePantalla(op, soloCamposDe(op.entrada, escrito)),
  );
}

export async function editarRecordatorio(
  id: string,
  ruta: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const op = operaciones.editarRecordatorio;
  return terminar(
    escrito,
    ruta,
    await ejecutarDesdePantalla(op, {
      ...soloCamposDe(op.entrada, escrito),
      id,
    }),
  );
}

/** Un id que no es un id: lo que contestaba el caso de uso, `DOM-0009`. */
function codigoDe(resultado: Extract<Salida, { ok: false }>): string {
  return resultado.codigo === "ENTRADA" ? "DOM-0009" : resultado.codigo;
}

function conError(ruta: string, codigo: string): string {
  const destino = segura(ruta);
  return `${destino}${destino.includes("?") ? "&" : "?"}error=${codigo}`;
}

/** Una acción sin formulario: vuelve a `ruta` en el lugar, o a `ruta` con el código si la rechazan. */
async function enElRecordatorio(
  ruta: string,
  resultado: Salida,
): Promise<void> {
  if (resultado.ok) {
    await volverEnElLugar(segura(ruta), { conParametros: true });
    return;
  }
  redirect(conError(ruta, codigoDe(resultado)));
}

export async function marcarRecordatorioHecho(
  id: string,
  hecho: boolean,
  ruta: string,
): Promise<void> {
  return enElRecordatorio(
    ruta,
    await ejecutarDesdePantalla(operaciones.marcarRecordatorioHecho, {
      id,
      hecho,
    }),
  );
}

export async function terminarRepeticionDeRecordatorio(
  id: string,
  ruta: string,
): Promise<void> {
  return enElRecordatorio(
    ruta,
    await ejecutarDesdePantalla(operaciones.terminarRepeticion, { id }),
  );
}

/** Al borrar se sale de la ventana: `rutaAlCerrar` es el calendario sin ella. */
export async function borrarRecordatorio(
  id: string,
  rutaAlCerrar: string,
): Promise<void> {
  const resultado = await ejecutarDesdePantalla(
    operaciones.borrarRecordatorio,
    {
      id,
    },
  );
  redirect(
    resultado.ok
      ? segura(rutaAlCerrar)
      : conError(rutaAlCerrar, codigoDe(resultado)),
  );
}
