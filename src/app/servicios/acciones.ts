"use server";

/**
 * Las acciones de escritura de Servicios (F2-04, ADR 0033). El `Actor` sale
 * solo de la sesión, y si esa persona puede escribir lo decide el caso de uso.
 *
 * Las del formulario (alta, edición, baja, cargar y anular una cotización, una orden de compra, una factura o un suceso, elegir la modalidad de facturación y ajustar la cuota) devuelven su estado, como las del
 * molde de ABM. El cambio de estado y los sitios son formularios sin
 * JavaScript: si el caso de uso los rechaza, vuelven a la pantalla del servicio
 * con el código del error en la URL.
 */

import type { ErroresPorCampo } from "../../casos-uso/abm/abm.ts";
import { CLIENTES } from "../../casos-uso/abm/clientes.ts";
import type { Ajuste } from "../../casos-uso/servicios/ajustes.ts";
import type { OrigenDeAnulacion } from "../../casos-uso/servicios/sucesos.ts";
import { pantallaDeCodigo } from "../../casos-uso/sesion/errores.ts";
import type { Actor } from "../../dominio/compartido/actor.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import type { ResultadoDeOperacion } from "../../server/operaciones/ejecutar.ts";
import * as operaciones from "../../server/operaciones/servicios.ts";
import type { EstadoFormulario } from "../_ui/formulario-abm.tsx";
import {
  ejecutarDesdePantalla,
  soloCamposDe,
} from "../_ui/operacion-desde-pantalla.ts";
import { volverEnElLugar } from "../_ui/volver-en-el-lugar.ts";
import { conActorDeSesion } from "../(auth)/sesion-actual.ts";
import {
  archivoSubidoEn,
  archivosPorFila,
  escritoEn,
} from "../catalogo/_abm/escrito.ts";
import { panelDeLaEtapaActual } from "./[id]/rutas.ts";

const RUTA = "/servicios";

/**
 * Vuelve a la pantalla de `ruta` después de escribir: si es un servicio, al
 * panel de la etapa en la que quedó (F6-01). `refresh` hace que se vuelva a
 * dibujar también el layout del servicio (estado, línea de etapas, sucesos,
 * historial): sin él, Next reusa el que ya tenía al navegar dentro del mismo
 * servicio.
 */
async function volverA(ruta: string): Promise<void> {
  await volverEnElLugar(await panelDeLaEtapaActual(ruta));
}

type Escritura =
  | { readonly ok: true; readonly ruta: string }
  | { readonly ok: false; readonly errores: ErroresPorCampo };

async function escribir(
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
  await volverA(resultado.valor.ruta);
  return { escrito, errores: {}, hecho: true };
}

/** Cierra una acción de formulario con el resultado de la operación: errores en el campo, error de pantalla o vuelta al lugar. */
async function terminar<S>(
  escrito: Record<string, string>,
  resultado: ResultadoDeOperacion<S>,
  ruta: (valor: S) => string,
): Promise<EstadoFormulario> {
  if (!resultado.ok) {
    return resultado.codigo === "ENTRADA"
      ? { escrito, errores: resultado.errores ?? {} }
      : { escrito, errores: {}, error: pantallaDeCodigo(resultado.codigo) };
  }
  await volverA(ruta(resultado.valor));
  return { escrito, errores: {}, hecho: true };
}

/** El alta lleva a la pantalla del servicio nuevo: ahí se marcan sus sitios. */
export async function crearServicio(
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const op = operaciones.crearServicio;
  return terminar(
    escrito,
    await ejecutarDesdePantalla(op, soloCamposDe(op.entrada, escrito)),
    ({ id }) => `${RUTA}/${id}`,
  );
}

export type ResultadoDeTipoNuevo =
  | { readonly ok: true; readonly id: string; readonly nombre: string }
  | { readonly ok: false; readonly mensaje: string };

/** Da de alta un tipo de servicio desde el alta de un servicio, sin salir de ella (SYSTEM_SPEC 7.1). */
export async function crearTipoDeServicio(
  nombre: string,
  modalidad: string,
): Promise<ResultadoDeTipoNuevo> {
  const resultado = await ejecutarDesdePantalla(
    operaciones.crearTipoDeServicio,
    { nombre, modalidad },
  );
  if (resultado.ok) {
    return { ok: true, ...resultado.valor };
  }
  return {
    ok: false,
    mensaje:
      resultado.codigo === "ENTRADA"
        ? (Object.values(resultado.errores ?? {})[0] ??
          "No se pudo crear el tipo.")
        : resultado.mensaje,
  };
}

export type ResultadoDeClienteNuevo = EstadoFormulario & {
  readonly creado?: { readonly id: string; readonly nombre: string };
};

/** Da de alta un cliente desde el alta de un servicio, sin salir de ella: mismos campos y validaciones del ABM. */
export async function crearClienteEnLinea(
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<ResultadoDeClienteNuevo> {
  const escrito = escritoEn(formulario);
  const op = operaciones.crearClienteEnLinea;
  const resultado = await ejecutarDesdePantalla(
    op,
    soloCamposDe(op.entrada, escrito),
  );
  if (!resultado.ok) {
    return resultado.codigo === "ENTRADA"
      ? { escrito, errores: resultado.errores ?? {} }
      : { escrito, errores: {}, error: pantallaDeCodigo(resultado.codigo) };
  }
  return { escrito, errores: {}, hecho: true, creado: resultado.valor };
}

export async function guardarServicio(
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const op = operaciones.editarServicio;
  return terminar(
    escrito,
    await ejecutarDesdePantalla(op, {
      ...soloCamposDe(op.entrada, escrito),
      servicioId: id,
    }),
    () => `${RUTA}/${id}`,
  );
}

/** El responsable y la fecha estimada de inicio, desde el panel de «Adjudicado»: el resto del servicio queda como estaba. */
export async function guardarPlanificacionDeServicio(
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const op = operaciones.editarPlanificacion;
  return terminar(
    escrito,
    await ejecutarDesdePantalla(op, {
      ...soloCamposDe(op.entrada, escrito),
      servicioId: id,
    }),
    () => `${RUTA}/${id}`,
  );
}

/** La baja, ya confirmada. */
export async function darDeBajaServicio(
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return terminar(
    escritoEn(formulario),
    await ejecutarDesdePantalla(operaciones.darDeBajaServicio, {
      servicioId: id,
    }),
    () => RUTA,
  );
}

/** Cargar una cotización con su documento: vuelve a la pantalla del servicio. */
export async function cargarCotizacion(
  servicioId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const archivo = await archivoSubidoEn(formulario);
  const escrito = escritoEn(formulario);
  const op = operaciones.cargarCotizacion;
  return terminar(
    escrito,
    await ejecutarDesdePantalla(
      op,
      { ...soloCamposDe(op.entrada, escrito), servicioId },
      archivo,
    ),
    () => `${RUTA}/${servicioId}`,
  );
}

/** Cargar un documento de alcance: vuelve a la pantalla del servicio. */
export async function cargarDocumentoDeAlcance(
  servicioId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const archivo = await archivoSubidoEn(formulario);
  return terminar(
    escritoEn(formulario),
    await ejecutarDesdePantalla(
      operaciones.cargarDocumentoDeAlcance,
      { servicioId },
      archivo,
    ),
    () => `${RUTA}/${servicioId}`,
  );
}

/** La anulación, ya confirmada. */
export async function anularCotizacion(
  servicioId: string,
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return terminar(
    escritoEn(formulario),
    await ejecutarDesdePantalla(operaciones.anularCotizacion, {
      cotizacionId: id,
    }),
    () => `${RUTA}/${servicioId}`,
  );
}

/** Cargar una orden de compra, con su documento si se eligió uno. */
export async function cargarOrdenDeCompra(
  servicioId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const archivo = await archivoSubidoEn(formulario);
  const escrito = escritoEn(formulario);
  const op = operaciones.cargarOrdenDeCompra;
  return terminar(
    escrito,
    await ejecutarDesdePantalla(
      op,
      { ...soloCamposDe(op.entrada, escrito), servicioId },
      archivo,
    ),
    () => `${RUTA}/${servicioId}`,
  );
}

/** Cargar una orden que reemplaza a la vigente. */
export async function reemplazarOrdenDeCompra(
  servicioId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const archivo = await archivoSubidoEn(formulario);
  const escrito = escritoEn(formulario);
  const op = operaciones.reemplazarOrdenDeCompra;
  return terminar(
    escrito,
    await ejecutarDesdePantalla(
      op,
      { ...soloCamposDe(op.entrada, escrito), servicioId },
      archivo,
    ),
    () => `${RUTA}/${servicioId}`,
  );
}

/** Ampliar la orden de compra vigente. */
export async function ampliarOrdenDeCompra(
  servicioId: string,
  ordenId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const archivo = await archivoSubidoEn(formulario);
  const escrito = escritoEn(formulario);
  const op = operaciones.ampliarOrdenDeCompra;
  return terminar(
    escrito,
    await ejecutarDesdePantalla(
      op,
      { ...soloCamposDe(op.entrada, escrito), ordenId },
      archivo,
    ),
    () => `${RUTA}/${servicioId}`,
  );
}

/** Anular una ampliación, ya confirmada. */
export async function anularAmpliacionDeOrden(
  servicioId: string,
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return terminar(
    escritoEn(formulario),
    await ejecutarDesdePantalla(operaciones.anularAmpliacionDeOrden, {
      ampliacionId: id,
    }),
    () => `${RUTA}/${servicioId}`,
  );
}

/** Completar o cambiar el tipo de cambio de una orden de compra. */
export async function guardarCambioDeOrdenDeCompra(
  servicioId: string,
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const op = operaciones.cambiarTipoDeCambioDeOrden;
  return terminar(
    escrito,
    await ejecutarDesdePantalla(op, {
      ...soloCamposDe(op.entrada, escrito),
      ordenId: id,
    }),
    () => `${RUTA}/${servicioId}`,
  );
}

/** La anulación, ya confirmada. */
export async function anularOrdenDeCompra(
  servicioId: string,
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return terminar(
    escritoEn(formulario),
    await ejecutarDesdePantalla(operaciones.anularOrdenDeCompra, {
      ordenId: id,
    }),
    () => `${RUTA}/${servicioId}`,
  );
}

/** Cargar una factura, con su documento si se eligió uno. */
export async function cargarFactura(
  servicioId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const archivo = await archivoSubidoEn(formulario);
  const escrito = escritoEn(formulario);
  const op = operaciones.cargarFactura;
  return terminar(
    escrito,
    await ejecutarDesdePantalla(
      op,
      { ...soloCamposDe(op.entrada, escrito), servicioId },
      archivo,
    ),
    () => `${RUTA}/${servicioId}`,
  );
}

/** Cargar un anticipo: una factura sin período, contra la orden vigente. */
export async function cargarAnticipo(
  servicioId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const archivo = await archivoSubidoEn(formulario);
  const escrito = escritoEn(formulario);
  const op = operaciones.cargarAnticipo;
  return terminar(
    escrito,
    await ejecutarDesdePantalla(
      op,
      { ...soloCamposDe(op.entrada, escrito), servicioId },
      archivo,
    ),
    () => `${RUTA}/${servicioId}`,
  );
}

/** Completar o cambiar el tipo de cambio de una factura. */
export async function guardarCambioDeFactura(
  servicioId: string,
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const op = operaciones.cambiarTipoDeCambioDeFactura;
  return terminar(
    escrito,
    await ejecutarDesdePantalla(op, {
      ...soloCamposDe(op.entrada, escrito),
      facturaId: id,
    }),
    () => `${RUTA}/${servicioId}`,
  );
}

/** La anulación, ya confirmada. */
export async function anularFactura(
  servicioId: string,
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return terminar(
    escritoEn(formulario),
    await ejecutarDesdePantalla(operaciones.anularFactura, { facturaId: id }),
    () => `${RUTA}/${servicioId}`,
  );
}

/** Cargar una nota de crédito, una de débito o una factura adicional (F6-03). */
export async function cargarAjuste(
  servicioId: string,
  ajuste: Ajuste,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const archivo = await archivoSubidoEn(formulario);
  const escrito = escritoEn(formulario);
  const op = operaciones.cargarAjuste;
  return terminar(
    escrito,
    await ejecutarDesdePantalla(
      op,
      { ...soloCamposDe(op.entrada, escrito), servicioId, ajuste },
      archivo,
    ),
    () => `${RUTA}/${servicioId}`,
  );
}

/** Emitir la factura adicional de un recargo aprobado o la nota de crédito de un descuento aprobado (R5): se liga al ajuste. */
export async function cargarAjusteDesde(
  servicioId: string,
  ajuste: Ajuste,
  ajusteId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const archivo = await archivoSubidoEn(formulario);
  const escrito = escritoEn(formulario);
  const op = operaciones.cargarAjuste;
  return terminar(
    escrito,
    await ejecutarDesdePantalla(
      op,
      {
        ...soloCamposDe(op.entrada, escrito),
        servicioId,
        ajuste,
        desdeAjusteId: ajusteId,
      },
      archivo,
    ),
    () => `${RUTA}/${servicioId}`,
  );
}

/** Proponer un recargo o un descuento (R5). */
export async function proponerAjusteDeFacturacion(
  servicioId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const archivo = await archivoSubidoEn(formulario);
  const escrito = escritoEn(formulario);
  const op = operaciones.proponerAjusteDeFacturacion;
  return terminar(
    escrito,
    await ejecutarDesdePantalla(
      op,
      { ...soloCamposDe(op.entrada, escrito), servicioId },
      archivo,
    ),
    () => `${RUTA}/${servicioId}`,
  );
}

/** Aprobar un ajuste propuesto (solo administrador). */
export async function aprobarAjusteDeFacturacion(
  servicioId: string,
  id: string,
): Promise<void> {
  return enElServicio(
    servicioId,
    await ejecutarDesdePantalla(operaciones.aprobarAjusteDeFacturacion, {
      ajusteDeFacturacionId: id,
    }),
  );
}

/** Rechazar un ajuste propuesto, con el motivo del formulario (solo administrador). */
export async function rechazarAjusteDeFacturacion(
  servicioId: string,
  id: string,
  formulario: FormData,
): Promise<void> {
  const { motivo } = escritoEn(formulario);
  return enElServicio(
    servicioId,
    await ejecutarDesdePantalla(operaciones.rechazarAjusteDeFacturacion, {
      ajusteDeFacturacionId: id,
      motivo,
    }),
  );
}

/** Anular un ajuste propuesto todavía pendiente (quien lo cargó). */
export async function anularAjusteDeFacturacion(
  servicioId: string,
  id: string,
): Promise<void> {
  return enElServicio(
    servicioId,
    await ejecutarDesdePantalla(operaciones.anularAjusteDeFacturacion, {
      ajusteDeFacturacionId: id,
    }),
  );
}

/** Anular un ajuste, con el motivo. */
export async function anularAjuste(
  servicioId: string,
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const op = operaciones.anularAjuste;
  return terminar(
    escrito,
    await ejecutarDesdePantalla(op, {
      ...soloCamposDe(op.entrada, escrito),
      ajusteId: id,
    }),
    () => `${RUTA}/${servicioId}`,
  );
}

/** Cobrar una factura, con el documento de la orden de pago si se eligió uno. Al guardar vuelve a `rutaAlVolver`: la pantalla desde la que se abrió la ventana. */
export async function cobrarFactura(
  facturaId: string,
  rutaAlVolver: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const archivo = await archivoSubidoEn(formulario);
  const certificados = await archivosPorFila(formulario, "retencion");
  return escribir(formulario, async (actor) => {
    const cobrada = await armado().cobros.registrar(
      actor,
      facturaId,
      escritoEn(formulario),
      archivo,
      certificados,
    );
    return cobrada.ok ? { ok: true, ruta: rutaAlVolver } : cobrada;
  });
}

/** La anulación de un cobro, ya confirmada. */
export async function anularCobro(
  servicioId: string,
  cobroId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return terminar(
    escritoEn(formulario),
    await ejecutarDesdePantalla(operaciones.anularCobro, { cobroId }),
    () => `${RUTA}/${servicioId}`,
  );
}

/** Cargar un suceso de un servicio o, sin servicio, una situación suelta del cliente. */
export async function registrarSuceso(
  clienteId: string,
  servicioId: string | null,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return escribir(formulario, async (actor) => {
    const cargado = await armado().sucesos.crear(
      actor,
      { clienteId, servicioId },
      escritoEn(formulario),
    );
    return cargado.ok
      ? {
          ok: true,
          ruta:
            servicioId === null
              ? `${CLIENTES.ruta}/${clienteId}`
              : `${RUTA}/${servicioId}`,
        }
      : cargado;
  });
}

/** La anulación de un suceso, con su motivo; vuelve a la pantalla desde la que se pidió. */
export async function anularSuceso(
  origen: OrigenDeAnulacion,
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return escribir(formulario, async (actor) => {
    const anulado = await armado().sucesos.marcarAnulado(
      actor,
      origen,
      id,
      escritoEn(formulario),
    );
    return anulado.ok
      ? {
          ok: true,
          ruta:
            "servicioId" in origen
              ? `${RUTA}/${origen.servicioId}`
              : `${CLIENTES.ruta}/${origen.clienteId}?pesta%C3%B1a=actividad`,
        }
      : anulado;
  });
}

/** Elegir o cambiar la modalidad de facturación (F3-03). */
export async function cambiarModalidadDeFacturacion(
  servicioId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const op = operaciones.cambiarModalidadDeFacturacion;
  return terminar(
    escrito,
    await ejecutarDesdePantalla(op, {
      ...soloCamposDe(op.entrada, escrito),
      servicioId,
    }),
    () => `${RUTA}/${servicioId}`,
  );
}

/** Un ajuste de la cuota mensual (F3-03). */
export async function ajustarCuota(
  servicioId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const op = operaciones.ajustarCuota;
  return terminar(
    escrito,
    await ejecutarDesdePantalla(op, {
      ...soloCamposDe(op.entrada, escrito),
      servicioId,
    }),
    () => `${RUTA}/${servicioId}`,
  );
}

/** Vuelve al servicio; si la operación rechazó, con el código en la URL (un rechazo de campos no se avisaba: se ignora, como antes). */
async function enElServicio(
  id: string,
  resultado: { readonly ok: boolean; readonly codigo?: string },
): Promise<void>;
async function enElServicio(
  id: string,
  trabajo: (actor: Actor) => Promise<void>,
): Promise<void>;
async function enElServicio(
  id: string,
  uno:
    | { readonly ok: boolean; readonly codigo?: string }
    | ((actor: Actor) => Promise<void>),
): Promise<void> {
  const ruta = `${RUTA}/${encodeURIComponent(id)}`;
  if (typeof uno === "function") {
    const resultado = await conActorDeSesion(uno);
    return volverA(resultado.ok ? ruta : `${ruta}?error=${resultado.codigo}`);
  }
  return volverA(
    uno.ok || uno.codigo === "ENTRADA" ? ruta : `${ruta}?error=${uno.codigo}`,
  );
}

/** El estado al que pasa es el `value` del botón que se apretó. */
export async function cambiarEstadoDeServicio(
  id: string,
  formulario: FormData,
): Promise<void> {
  const { a = "", nota = "", inicioReal = "" } = escritoEn(formulario);
  return enElServicio(
    id,
    await ejecutarDesdePantalla(operaciones.cambiarEstadoDeServicio, {
      servicioId: id,
      a,
      nota,
      inicioReal,
    }),
  );
}

export async function guardarSitiosDeServicio(
  id: string,
  formulario: FormData,
): Promise<void> {
  const sitioIds = formulario
    .getAll("sitio")
    .filter((valor) => typeof valor === "string");
  return enElServicio(
    id,
    await ejecutarDesdePantalla(operaciones.guardarSitiosDeServicio, {
      servicioId: id,
      sitioIds,
    }),
  );
}

/** Cargar un hito del servicio. */
export async function cargarHito(
  servicioId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return escribir(formulario, async (actor) => {
    const cargado = await armado().planificacion.crearHito(
      actor,
      servicioId,
      escritoEn(formulario),
    );
    return cargado.ok ? { ok: true, ruta: `${RUTA}/${servicioId}` } : cargado;
  });
}

/** Cambiar el texto de un hito, en el lugar. */
export async function editarHito(
  servicioId: string,
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return escribir(formulario, async (actor) => {
    const guardado = await armado().planificacion.guardarHito(
      actor,
      id,
      escritoEn(formulario),
    );
    return guardado.ok ? { ok: true, ruta: `${RUTA}/${servicioId}` } : guardado;
  });
}

/** Quitar un hito de la lista. */
export async function quitarHito(
  servicioId: string,
  id: string,
): Promise<void> {
  return enElServicio(servicioId, (actor) =>
    armado().planificacion.marcarEliminadoHito(actor, id),
  );
}

/** Tildar un hito como realizado o destildarlo. */
export async function cambiarRealizadoDeHito(
  servicioId: string,
  id: string,
  realizado: boolean,
): Promise<void> {
  return enElServicio(servicioId, (actor) =>
    armado().planificacion.cambiarRealizadoDeHito(actor, id, realizado),
  );
}

/**
 * Destildar un hito pide el motivo (`motivo` en el formulario): el caso de uso
 * no lo guarda, así que queda como observación del servicio.
 */
export async function destildarHitoConMotivo(
  servicioId: string,
  clienteId: string,
  id: string,
  texto: string,
  formulario: FormData,
): Promise<void> {
  const { motivo = "" } = escritoEn(formulario);
  const hoy = new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  });
  return enElServicio(servicioId, async (actor) => {
    await armado().planificacion.cambiarRealizadoDeHito(actor, id, false);
    await armado().sucesos.crear(
      actor,
      { clienteId, servicioId },
      {
        fecha: hoy,
        texto: `Hito "${texto}" destildado: ${motivo.trim()}`,
        tipo: "observacion",
      },
    );
  });
}

/** Subir o bajar un hito un lugar en la lista. */
export async function cambiarOrdenDeHito(
  servicioId: string,
  id: string,
  sentido: "subir" | "bajar",
): Promise<void> {
  return enElServicio(servicioId, (actor) =>
    armado().planificacion.cambiarOrdenDeHito(actor, id, sentido),
  );
}

/** Copiar al final de los hitos los de la plantilla elegida (`plantilla` en el formulario). */
export async function aplicarPlantillaDeHitos(
  servicioId: string,
  formulario: FormData,
): Promise<void> {
  const { plantilla = "" } = escritoEn(formulario);
  return enElServicio(servicioId, (actor) =>
    armado().planificacion.crearHitosDePlantilla(actor, servicioId, plantilla),
  );
}

/** Copiar al final de los recursos los de la plantilla elegida (`plantilla` en el formulario). */
export async function aplicarPlantillaDeRecursos(
  servicioId: string,
  formulario: FormData,
): Promise<void> {
  const { plantilla = "" } = escritoEn(formulario);
  return enElServicio(servicioId, (actor) =>
    armado().planificacion.crearRecursosDePlantilla(
      actor,
      servicioId,
      plantilla,
    ),
  );
}

/** Cargar un recurso del servicio. */
export async function cargarRecurso(
  servicioId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return escribir(formulario, async (actor) => {
    const cargado = await armado().planificacion.crearRecurso(
      actor,
      servicioId,
      escritoEn(formulario),
    );
    return cargado.ok ? { ok: true, ruta: `${RUTA}/${servicioId}` } : cargado;
  });
}

/** Cambiar un recurso, en el lugar. */
export async function editarRecurso(
  servicioId: string,
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return escribir(formulario, async (actor) => {
    const guardado = await armado().planificacion.guardarRecurso(
      actor,
      id,
      escritoEn(formulario),
    );
    return guardado.ok ? { ok: true, ruta: `${RUTA}/${servicioId}` } : guardado;
  });
}

/** Quitar un recurso de la lista. */
export async function quitarRecurso(
  servicioId: string,
  id: string,
): Promise<void> {
  return enElServicio(servicioId, (actor) =>
    armado().planificacion.marcarEliminadoRecurso(actor, id),
  );
}

/** Cotizar la renovación de un vencimiento: sigue en el servicio nuevo, o vuelve a este con el error. */
export async function cotizarRenovacion(
  servicioId: string,
  id: string,
): Promise<void> {
  const resultado = await conActorDeSesion((actor) =>
    armado().vencimientos.renovar(actor, id),
  );
  return volverA(
    resultado.ok
      ? `${RUTA}/${encodeURIComponent(resultado.valor.servicioId)}`
      : `${RUTA}/${encodeURIComponent(servicioId)}?error=${resultado.codigo}`,
  );
}

/** Cargar un vencimiento a mano. */
export async function cargarVencimiento(
  servicioId: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return escribir(formulario, async (actor) => {
    const cargado = await armado().vencimientos.crear(
      actor,
      servicioId,
      escritoEn(formulario),
    );
    return cargado.ok ? { ok: true, ruta: `${RUTA}/${servicioId}` } : cargado;
  });
}

/** Corregir la fecha de un vencimiento pendiente. */
export async function corregirFechaDeVencimiento(
  servicioId: string,
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return escribir(formulario, async (actor) => {
    const corregido = await armado().vencimientos.cambiarFecha(
      actor,
      id,
      escritoEn(formulario),
    );
    return corregido.ok
      ? { ok: true, ruta: `${RUTA}/${servicioId}` }
      : corregido;
  });
}

/** Descartar un vencimiento pendiente, con su motivo. */
export async function descartarVencimiento(
  servicioId: string,
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  return escribir(formulario, async (actor) => {
    const descartado = await armado().vencimientos.marcarDescartado(
      actor,
      id,
      escritoEn(formulario),
    );
    return descartado.ok
      ? { ok: true, ruta: `${RUTA}/${servicioId}` }
      : descartado;
  });
}

/** La cotización del dólar para el formulario de una factura: texto listo para el campo, o `null` si no se pudo traer. */
export async function traerCotizacion(fuente: "billete" | "divisa"): Promise<{
  readonly valor: string;
  readonly fecha: string;
  readonly fuente: string;
} | null> {
  const resultado = await ejecutarDesdePantalla(operaciones.cotizacionDelDia, {
    fuente: fuente === "divisa" ? "divisa" : "billete",
  });
  return resultado.ok ? resultado.valor : null;
}
