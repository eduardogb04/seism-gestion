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
import { filasEnSuLugar } from "../../casos-uso/compartido/filas-escritas.ts";
import {
  esAtajoFiscal,
  MENSAJE_DEMASIADAS_LINEAS,
} from "../../casos-uso/egresos/desglose-de-egreso.ts";
import { PREFIJO_DE_LINEA } from "../../casos-uso/egresos/detalle-fiscal.ts";
import { pantallaDeCodigo } from "../../casos-uso/sesion/errores.ts";
import { crearGastoBancario } from "../../server/operaciones/bancos.ts";
import { escriturasDe } from "../../server/operaciones/catalogo.ts";
import * as operaciones from "../../server/operaciones/egresos.ts";
import { crearEgresoDeObligacion } from "../../server/operaciones/obligaciones.ts";
import type { ResultadoEnLinea } from "../_ui/alta-en-linea.tsx";
import type { EstadoFormulario } from "../_ui/formulario-abm.tsx";
import {
  ejecutarConArchivoDesdePantalla,
  ejecutarDesdePantalla,
  soloCamposDe,
} from "../_ui/operacion-desde-pantalla.ts";
import { volverEnElLugar } from "../_ui/volver-en-el-lugar.ts";
import { escritoEn } from "../catalogo/_abm/escrito.ts";
import { estadoFiscal } from "../impuestos/estado-fiscal.ts";

export async function registrarEgresoFiscal(
  vencimientoId: string,
  anio: number,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const resultado = await ejecutarConArchivoDesdePantalla(
    crearEgresoDeObligacion,
    {
      ...soloCamposDe(crearEgresoDeObligacion.entrada, escrito),
      vencimientoId,
    },
    formulario,
  );
  if (!resultado.ok) return estadoFiscal(escrito, resultado);
  redirect(`/impuestos/obligaciones?anio=${anio}&vencimiento=${vencimientoId}`);
}

/** Lo que dejó una operación con formulario: los campos a corregir o el error con su código. */
function rechazo(
  escrito: Record<string, string>,
  resultado: {
    readonly codigo: string;
    readonly errores?: Readonly<Record<string, string>>;
  },
): EstadoFormulario {
  return resultado.codigo === "ENTRADA"
    ? { escrito, errores: resultado.errores ?? {} }
    : { escrito, errores: {}, error: pantallaDeCodigo(resultado.codigo) };
}

/** Al guardar vuelve a `rutaAlVolver`: el detalle del egreso o el listado desde el que se abrió la ventana. */
export async function crearDesdeExtracto(
  cuentaId: string,
  lineaId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const resultado = await ejecutarConArchivoDesdePantalla(
    crearGastoBancario,
    {
      ...soloCamposDe(crearGastoBancario.entrada, escrito),
      cuentaId,
      lineaId,
    },
    formulario,
  );
  if (!resultado.ok) return rechazo(escrito, resultado);
  redirect(`/catalogo/cuentas/${encodeURIComponent(cuentaId)}?tab=conciliar`);
}

export async function registrarPagoDeEgreso(
  egresoId: string,
  rutaAlVolver: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const op = operaciones.registrarPagoDeEgreso;
  const resultado = await ejecutarDesdePantalla(op, {
    ...soloCamposDe(op.entrada, escrito),
    egresoId,
  });
  if (!resultado.ok) {
    return rechazo(escrito, resultado);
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
  const resultado = await ejecutarDesdePantalla(
    operaciones.anularPagoDeEgreso,
    {
      pagoId,
    },
  );
  if (!resultado.ok) {
    return rechazo({}, resultado);
  }
  // Vuelve navegando: la ventana `?anular=` es de un pago que ya no está vigente.
  redirect(`/egresos/${egresoId}`);
}

/** Las líneas del desglose del formulario, en su lugar; `null` si hay de más. */
function lineasDe(escrito: Record<string, string>) {
  return filasEnSuLugar(escrito, PREFIJO_DE_LINEA, [
    "concepto",
    "jurisdiccion",
    "importe",
  ]);
}

/** Se rechaza el formulario entero: guardar solo las líneas que entran dejaría el egreso incompleto. */
function conLineasDeMas(escrito: Record<string, string>): EstadoFormulario {
  return { escrito, errores: { desglose: MENSAJE_DEMASIADAS_LINEAS } };
}

/** El detalle fiscal del egreso (B1): tipo de comprobante, número, período y desglose. Se queda en la pantalla del egreso. */
export async function guardarDetalleFiscal(
  egresoId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const lineas = lineasDe(escrito);
  if (lineas === null) {
    return conLineasDeMas(escrito);
  }
  const op = operaciones.guardarDetalleFiscal;
  const resultado = await ejecutarConArchivoDesdePantalla(
    op,
    {
      ...soloCamposDe(op.entrada, escrito),
      egresoId,
      lineas,
    },
    formulario,
  );
  if (!resultado.ok) {
    return rechazo(escrito, resultado);
  }
  await volverEnElLugar(`/egresos/${egresoId}`, { conParametros: true });
  return { escrito, errores: {}, hecho: true };
}

/**
 * El alta común de un egreso, con el desglose fiscal en el mismo formulario
 * (`egresos.crear` con sus líneas). Si el desglose no cierra con el importe no
 * se crea nada y vuelve lo escrito con el error en `desglose`. Al guardar vuelve
 * al listado, como el alta del molde.
 */
export async function crearEgreso(
  vuelta: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const op = escriturasDe("Egreso")?.crear;
  if (op === undefined) {
    return { escrito, errores: {}, error: pantallaDeCodigo("DOM-0009") };
  }
  const lineas = lineasDe(escrito);
  if (lineas === null) {
    return conLineasDeMas(escrito);
  }
  const resultado = await ejecutarConArchivoDesdePantalla(
    op,
    { ...soloCamposDe(op.entrada, escrito), lineas },
    formulario,
  );
  if (!resultado.ok) {
    return rechazo(escrito, resultado);
  }
  await volverEnElLugar(`/egresos?${vuelta}`, { conParametros: true });
  return { escrito, errores: {}, hecho: true };
}

/** Los datos de la factura del exterior (B3): país, NIF y el IVA de la importación. */
export async function guardarDatosDelExterior(
  egresoId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const op = operaciones.guardarDatosDelExteriorDeEgreso;
  const resultado = await ejecutarDesdePantalla(op, {
    ...soloCamposDe(op.entrada, escrito),
    egresoId,
  });
  if (!resultado.ok) {
    return rechazo(escrito, resultado);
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
    await ejecutarDesdePantalla(operaciones.aplicarAtajoFiscal, {
      egresoId,
      atajo,
    });
  }
  refresh();
}

/** Da de alta un proveedor desde el alta de un egreso, sin salir de ella: mismos campos y validaciones del ABM. */
export async function crearProveedorEnLinea(
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<ResultadoEnLinea> {
  const escrito = escritoEn(formulario);
  const op = escriturasDe("Proveedor")?.crear;
  if (op === undefined) {
    return { escrito, errores: {}, error: pantallaDeCodigo("DOM-0009") };
  }
  const resultado = await ejecutarDesdePantalla(
    op,
    soloCamposDe(op.entrada, escrito),
  );
  if (!resultado.ok) {
    return rechazo(escrito, resultado);
  }
  const { id } = resultado.valor as { readonly id: string };
  return {
    escrito,
    errores: {},
    hecho: true,
    creado: { id, nombre: (escrito.razonSocial ?? "").trim() },
  };
}
