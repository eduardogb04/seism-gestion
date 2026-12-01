"use server";

/**
 * Las acciones de la pantalla de pagos de un egreso (F2-09). El `Actor` sale
 * de la sesión y si esa persona puede escribir lo decide el caso de uso. Si
 * pasó, vuelven a la pantalla del egreso (que se dibuja de nuevo con el saldo);
 * si no, devuelven el estado del formulario: lo escrito y el mensaje de cada
 * campo, o el error con su código. Ninguna lanza un error del catálogo.
 */

import { refresh } from "next/cache.js";
import { redirect } from "next/navigation.js";
import type { Escrito } from "../../casos-uso/abm/definicion.ts";
import { PROVEEDORES } from "../../casos-uso/abm/proveedores.ts";
import { esAtajoFiscal } from "../../casos-uso/egresos/desglose-de-egreso.ts";
import { pantallaDeCodigo } from "../../casos-uso/sesion/errores.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import type { ResultadoEnLinea } from "../_ui/alta-en-linea.tsx";
import type { EstadoFormulario } from "../_ui/formulario-abm.tsx";
import { volverEnElLugar } from "../_ui/volver-en-el-lugar.ts";
import { conActorDeSesion } from "../(auth)/sesion-actual.ts";

/** Los campos del formulario, tal cual se escribieron. Lo que agrega React (`$ACTION_...`) no es de la persona. */
function escritoEn(formulario: FormData): Escrito {
  const escrito: Record<string, string> = {};
  for (const [nombre, valor] of formulario) {
    if (typeof valor === "string" && !nombre.startsWith("$ACTION_")) {
      escrito[nombre] = valor;
    }
  }
  return escrito;
}

/** Al guardar vuelve a `rutaAlVolver`: el detalle del egreso o el listado desde el que se abrió la ventana. */
export async function registrarPagoDeEgreso(
  egresoId: string,
  rutaAlVolver: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const resultado = await conActorDeSesion((actor) =>
    armado().pagos.registrarPago(actor, egresoId, escrito),
  );
  if (!resultado.ok) {
    return { escrito, errores: {}, error: pantallaDeCodigo(resultado.codigo) };
  }
  if (!resultado.valor.ok) {
    return { escrito, errores: resultado.valor.errores };
  }
  await volverEnElLugar(rutaAlVolver, { conParametros: true });
  return { escrito, errores: {}, hecho: true };
}

/** La anulación, ya confirmada. */
export async function anularPagoDeEgreso(
  egresoId: string,
  pagoId: string,
  _previo: EstadoFormulario,
): Promise<EstadoFormulario> {
  const resultado = await conActorDeSesion((actor) =>
    armado().pagos.marcarPagoAnulado(actor, pagoId),
  );
  if (!resultado.ok) {
    return {
      escrito: {},
      errores: {},
      error: pantallaDeCodigo(resultado.codigo),
    };
  }
  // Vuelve navegando: la ventana `?anular=` es de un pago que ya no está vigente.
  redirect(`/egresos/${egresoId}`);
}

/** El detalle fiscal del egreso (B1): tipo de comprobante, número, período y desglose. Se queda en la pantalla del egreso. */
export async function guardarDetalleFiscal(
  egresoId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const resultado = await conActorDeSesion((actor) =>
    armado().detalleFiscal.guardar(actor, egresoId, escrito),
  );
  if (!resultado.ok) {
    return { escrito, errores: {}, error: pantallaDeCodigo(resultado.codigo) };
  }
  if (!resultado.valor.ok) {
    return { escrito, errores: resultado.valor.errores };
  }
  await volverEnElLugar(`/egresos/${egresoId}`, { conParametros: true });
  return { escrito, errores: {}, hecho: true };
}

/** Un atajo del desglose: completa las líneas desde el total y refresca la pantalla. */
export async function aplicarAtajoFiscal(
  egresoId: string,
  atajo: string,
): Promise<void> {
  if (esAtajoFiscal(atajo)) {
    await conActorDeSesion((actor) =>
      armado().detalleFiscal.aplicarAtajo(actor, egresoId, atajo),
    );
  }
  refresh();
}

/** Da de alta un proveedor desde el alta de un egreso, sin salir de ella: mismos campos y validaciones del ABM. */
export async function crearProveedorEnLinea(
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<ResultadoEnLinea> {
  const escrito = escritoEn(formulario);
  const resultado = await conActorDeSesion((actor) =>
    armado().abm.crear(actor, PROVEEDORES, escrito),
  );
  if (!resultado.ok) {
    return { escrito, errores: {}, error: pantallaDeCodigo(resultado.codigo) };
  }
  if (!resultado.valor.ok) {
    return { escrito, errores: resultado.valor.errores };
  }
  const { id, razonSocial } = resultado.valor.registro.valor;
  return {
    escrito,
    errores: {},
    hecho: true,
    creado: { id, nombre: razonSocial },
  };
}
