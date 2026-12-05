"use server";

/**
 * Las acciones de escritura de todos los ABM (F1-03, ADR 0031). Las pantallas
 * del molde les atan el nombre de la entidad (y el id): llegan de afuera. Pasan
 * por el registro de operaciones (`<entidad>.crear`, `.editar`, `.dar_de_baja`):
 * el `Actor` sale solo de la sesión, y si esa persona puede escribir lo decide
 * el caso de uso.
 *
 * Si pasó, redirigen al listado, con la búsqueda, el orden y la página que
 * tenía (`vuelta`, lo que va después del `?`: cambia los parámetros del
 * listado, nunca a dónde se va). Si no, devuelven el estado del formulario: lo
 * que la persona escribió y el mensaje de cada campo, o el error con su código
 * (también una entidad o un id que no existen: `DOM-0009`). Ninguna lanza un
 * error del catálogo.
 */

import { redirect } from "next/navigation.js";
import { conDefinicion } from "../../../casos-uso/abm/definiciones.ts";
import { pantallaDeCodigo } from "../../../casos-uso/sesion/errores.ts";
import { escriturasDe } from "../../../server/operaciones/catalogo.ts";
import type { ResultadoDeOperacion } from "../../../server/operaciones/ejecutar.ts";
import type { EstadoFormulario } from "../../_ui/formulario-abm.tsx";
import {
  ejecutarDesdePantalla,
  soloCamposDe,
} from "../../_ui/operacion-desde-pantalla.ts";
import { volverEnElLugar } from "../../_ui/volver-en-el-lugar.ts";
import { archivoSubidoEn, escritoEn } from "./escrito.ts";

/** Una entidad que no es de ningún ABM: lo que contestaba el caso de uso, `DOM-0009`. */
const SIN_ENTIDAD = (escrito: Record<string, string>): EstadoFormulario => ({
  escrito,
  errores: {},
  error: pantallaDeCodigo("DOM-0009"),
});

async function terminar(
  escrito: Record<string, string>,
  entidad: string,
  vuelta: string,
  resultado: ResultadoDeOperacion<unknown>,
  // La baja vuelve siempre al listado: la ventana `?baja=` es de un registro que ya no está.
  { navegar = false }: { readonly navegar?: boolean } = {},
): Promise<EstadoFormulario> {
  if (!resultado.ok) {
    return resultado.codigo === "ENTRADA"
      ? { escrito, errores: resultado.errores ?? {} }
      : { escrito, errores: {}, error: pantallaDeCodigo(resultado.codigo) };
  }
  const ruta = `${conDefinicion(entidad, (definicion) => definicion.ruta)}?${vuelta}`;
  if (navegar) {
    redirect(ruta);
  }
  await volverEnElLugar(ruta, { conParametros: true });
  return { escrito, errores: {}, hecho: true };
}

export async function crearRegistro(
  entidad: string,
  vuelta: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const op = escriturasDe(entidad)?.crear;
  if (op === undefined) {
    return SIN_ENTIDAD(escrito);
  }
  return terminar(
    escrito,
    entidad,
    vuelta,
    await ejecutarDesdePantalla(
      op,
      soloCamposDe(op.entrada, escrito),
      await archivoSubidoEn(formulario),
    ),
  );
}

export async function guardarRegistro(
  entidad: string,
  id: string,
  vuelta: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const op = escriturasDe(entidad)?.editar;
  if (op === undefined) {
    return SIN_ENTIDAD(escrito);
  }
  return terminar(
    escrito,
    entidad,
    vuelta,
    await ejecutarDesdePantalla(
      op,
      { ...soloCamposDe(op.entrada, escrito), id },
      await archivoSubidoEn(formulario),
    ),
  );
}

/** La baja, ya confirmada. */
export async function darDeBajaRegistro(
  entidad: string,
  id: string,
  vuelta: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const op = escriturasDe(entidad)?.darDeBaja;
  if (op === undefined) {
    return SIN_ENTIDAD(escrito);
  }
  return terminar(
    escrito,
    entidad,
    vuelta,
    await ejecutarDesdePantalla(op, { id }),
    { navegar: true },
  );
}
