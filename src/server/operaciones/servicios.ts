/**
 * Operaciones de Servicios, primera mitad (O2a): el servicio, sus cotizaciones,
 * documentos de alcance, órdenes de compra, facturas, ajustes, cobros y
 * facturación, más las lecturas del listado, del detalle y de lo por cobrar.
 * Cada una llama al mismo caso de uso que la acción de pantalla de siempre: los
 * permisos y las reglas siguen siendo del caso de uso.
 *
 * La entrada de las escrituras tiene exactamente las claves que el caso de uso
 * lee del `Escrito` (textos); `escritoDe` la vuelve a ese `Escrito`.
 */

import { z } from "zod";
import type { ErroresPorCampo } from "../../casos-uso/abm/abm.ts";
import { CAMIONES } from "../../casos-uso/abm/camiones.ts";
import { CLIENTES } from "../../casos-uso/abm/clientes.ts";
import {
  type CamposAbm,
  camposDe,
  MARCADA,
} from "../../casos-uso/abm/definicion.ts";
import { TIPOS_DE_SERVICIO } from "../../casos-uso/abm/tipos-de-servicio.ts";
import { nombreDeFila } from "../../casos-uso/compartido/filas-escritas.ts";
import { AJUSTES } from "../../casos-uso/servicios/ajustes.ts";
import {
  CAMPOS_DE_HITO,
  CAMPOS_DE_RECURSO,
} from "../../casos-uso/servicios/planificacion.ts";
import {
  CAMPOS_DE_DESCARTE,
  CAMPOS_DE_FECHA,
  CAMPOS_DE_VENCIMIENTO,
} from "../../casos-uso/servicios/vencimientos.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import type { Rechazo } from "../ia/leer-comprobante.ts";
import {
  type LecturaDeCotizacion,
  leerCotizacionDeServicio,
} from "../ia/leer-cotizacion.ts";
import {
  filtrosDe,
  listadoDeServicios as listadoDeLaPantalla,
} from "../servicios.ts";
import { cotizacionDolar } from "../tipo-de-cambio.ts";
import {
  entradaDeCampos,
  escritoDeCampos,
  formaDeCampos,
  LARGO_DE_FUENTE,
} from "./campos.ts";
import {
  definirOperacion,
  type Operacion,
  RechazoPorCampos,
} from "./operacion.ts";

// ---------------------------------------------------------------- piezas

const texto = (maximo = 5000) => z.string().max(maximo).optional();
const id = () => z.string().max(64);
const numero = z.union([z.number(), z.string().max(30)]).optional();
const siNo = z.union([z.boolean(), z.string().max(10)]).optional();

/** Importe con su moneda y, si es en dólares, su tipo de cambio y de dónde sale. */
const IMPORTE_CON_CAMBIO = {
  importe: numero,
  importeMoneda: texto(10),
  cambio: numero,
  cambioFuente: texto(LARGO_DE_FUENTE),
};

/** Lo fiscal de un comprobante emitido. */
const FISCAL = {
  letra: texto(10),
  puntoVenta: numero,
  numeroComprobante: numero,
  cae: texto(40),
  caeVencimiento: texto(10),
};

const COMPROBANTE = {
  ...FISCAL,
  fecha: texto(10),
  vencimiento: texto(10),
  ...IMPORTE_CON_CAMBIO,
  alicuota: texto(10),
};

/** El `Escrito` (todo texto) del caso de uso: lo que viene en la entrada, sin lo que no es del formulario. */
function escritoDe(
  entrada: Readonly<Record<string, unknown>>,
  sinLaClave: readonly string[] = [],
): Record<string, string> {
  const escrito: Record<string, string> = {};
  for (const [clave, valor] of Object.entries(entrada)) {
    if (sinLaClave.includes(clave) || valor === undefined || valor === null) {
      continue;
    }
    if (typeof valor === "boolean") {
      if (valor) {
        escrito[clave] = MARCADA;
      }
      continue;
    }
    escrito[clave] = Array.isArray(valor) ? valor.join("\n") : String(valor);
  }
  return escrito;
}

/** Si el caso de uso rechazó campos, se tira; si no, se sigue con el resultado bueno. */
function aprobado<A extends { readonly ok: true }>(
  resultado: A | { readonly ok: false; readonly errores: ErroresPorCampo },
): A {
  if (!resultado.ok) {
    throw new RechazoPorCampos(resultado.errores);
  }
  return resultado;
}

/** JSON plano: `bigint` a texto, fechas a ISO. */
function aPlano(valor: unknown): unknown {
  if (typeof valor === "bigint") {
    return valor.toString();
  }
  if (valor instanceof Date) {
    return valor.toISOString();
  }
  if (Array.isArray(valor)) {
    return valor.map(aPlano);
  }
  if (valor !== null && typeof valor === "object") {
    return Object.fromEntries(
      Object.entries(valor).map(([clave, uno]) => [clave, aPlano(uno)]),
    );
  }
  return valor;
}

const OK = { ok: true as const };

/** Como `entradaDeCampos`, pero con las claves propias tipadas (el id queda `string`, no `unknown`). */
function conCampos<X extends z.ZodRawShape>(campos: CamposAbm, extra: X) {
  return z
    .object({
      ...(formaDeCampos(campos) as Record<never, never>),
      ...extra,
    })
    .strict();
}
const SOLO_SERVICIO = z.object({ servicioId: id() }).strict();

// ---------------------------------------------------------------- el servicio

const DATOS_DE_SERVICIO = {
  clienteId: texto(64),
  tipoServicioId: texto(64),
  titulo: texto(),
  modalidad: texto(40),
  responsableId: texto(64),
  fechaPedido: texto(10),
  llevaFactura: siNo,
  vigenciaDesde: texto(10),
  vigenciaHasta: texto(10),
  observaciones: texto(),
};

export const crearServicio = definirOperacion({
  nombre: "servicios.crear",
  descripcion:
    "Da de alta un servicio de un cliente: tipo, título, contratación (puntual o recurrente), responsable, fecha de pedido y, si es recurrente, su vigencia. Pide antes el cliente y el tipo de servicio (servicios.crear_cliente, servicios.crear_tipo). Devuelve el id del servicio nuevo, que arranca en «Creado».",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object(DATOS_DE_SERVICIO).strict(),
  async ejecutar({ actor }, entrada) {
    const creado = aprobado(
      await armado().servicios.crear(actor, escritoDe(entrada)),
    );
    return { id: creado.id };
  },
});

export const crearTipoDeServicio = definirOperacion({
  nombre: "servicios.crear_tipo",
  descripcion:
    "Da de alta un tipo de servicio activo con su nombre y su modalidad de contratación. Se usa desde el alta de un servicio cuando falta el tipo. Devuelve su id y su nombre.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({ nombre: z.string().max(500), modalidad: z.string().max(40) })
    .strict(),
  async ejecutar({ actor }, { nombre, modalidad }) {
    const creado = aprobado(
      await armado().abm.crear(actor, TIPOS_DE_SERVICIO, {
        nombre,
        modalidad,
        activo: MARCADA,
      }),
    );
    return {
      id: creado.registro.valor.id,
      nombre: creado.registro.valor.nombre,
    };
  },
});

const CAMPOS_DE_CLIENTE = camposDe(CLIENTES);

export const crearClienteEnLinea = definirOperacion({
  nombre: "servicios.crear_cliente",
  descripcion:
    "Da de alta un cliente desde el alta de un servicio, con los mismos campos y validaciones del catálogo de clientes. Devuelve su id y su nombre (razón social).",
  tipo: "escritura",
  usaIa: false,
  entrada: entradaDeCampos(CAMPOS_DE_CLIENTE),
  async ejecutar({ actor }, entrada) {
    const creado = aprobado(
      await armado().abm.crear(
        actor,
        CLIENTES,
        escritoDeCampos(CAMPOS_DE_CLIENTE, entrada),
      ),
    );
    return {
      id: creado.registro.valor.id,
      nombre: creado.registro.valor.razonSocial,
    };
  },
});

export const editarServicio = definirOperacion({
  nombre: "servicios.editar",
  descripcion:
    "Cambia los datos de un servicio (cliente, tipo, título, contratación, responsable, fechas, vigencia, observaciones) con las mismas reglas del alta. Pide el id del servicio.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      servicioId: id(),
      ...DATOS_DE_SERVICIO,
      fechaInicioEstimada: texto(10),
    })
    .strict(),
  async ejecutar({ actor }, { servicioId, ...datos }) {
    aprobado(
      await armado().servicios.guardar(actor, servicioId, escritoDe(datos)),
    );
    return { id: servicioId };
  },
});

export const editarPlanificacion = definirOperacion({
  nombre: "servicios.editar_planificacion",
  descripcion:
    "Cambia solo el responsable y la fecha estimada de inicio de un servicio; el resto de sus datos queda como estaba. Se usa en la etapa «Adjudicado».",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      servicioId: id(),
      responsableId: texto(64),
      fechaInicioEstimada: texto(10),
    })
    .strict(),
  async ejecutar({ actor }, { servicioId, ...cambios }) {
    const { escrito } = await armado().servicios.formulario(servicioId);
    aprobado(
      await armado().servicios.guardar(actor, servicioId, {
        ...escrito,
        ...escritoDe(cambios),
      }),
    );
    return { id: servicioId };
  },
});

export const darDeBajaServicio = definirOperacion({
  nombre: "servicios.dar_de_baja",
  descripcion:
    "Da de baja un servicio (baja lógica): solo si sigue en «Creado». Pedir confirmación antes.",
  tipo: "destructiva",
  usaIa: false,
  entrada: SOLO_SERVICIO,
  async ejecutar({ actor }, { servicioId }) {
    await armado().servicios.marcarEliminado(actor, servicioId);
    return OK;
  },
});

export const cambiarEstadoDeServicio = definirOperacion({
  nombre: "servicios.cambiar_estado",
  descripcion:
    "Pasa un servicio a otra etapa (a), con una nota opcional. Al pasar a «En ejecución» pide el inicio real (aaaa-mm-dd). Solo valen las transiciones que ofrece la etapa actual.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      servicioId: id(),
      a: z.string().max(40),
      nota: texto(),
      inicioReal: texto(10),
    })
    .strict(),
  async ejecutar({ actor }, { servicioId, a, nota, inicioReal }) {
    await armado().servicios.cambiarEstado(
      actor,
      servicioId,
      a,
      nota ?? "",
      inicioReal ?? "",
    );
    return OK;
  },
});

export const guardarSitiosDeServicio = definirOperacion({
  nombre: "servicios.guardar_sitios",
  descripcion:
    "Reemplaza los sitios que abarca un servicio. Todos tienen que ser sitios vigentes de su cliente.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({ servicioId: id(), sitioIds: z.array(id()).max(500) })
    .strict(),
  async ejecutar({ actor }, { servicioId, sitioIds }) {
    await armado().servicios.guardarSitios(actor, servicioId, sitioIds);
    return OK;
  },
});

// ---------------------------------------------------------------- cotizaciones y alcance

export const cargarCotizacion = definirOperacion({
  nombre: "servicios.cargar_cotizacion",
  descripcion:
    "Carga una cotización de un servicio con su documento (obligatorio, va como archivo adjunto): fecha, importe con su moneda y vigencia en días. Desde la segunda versión pide el motivo de la revisión. Opcionalmente crea con ella los hitos del servicio (texto y, si se cobran, un importe con su moneda o un porcentaje, nunca los dos); los hitos que ya tiene no se tocan. Devuelve su id y su versión.",
  tipo: "escritura",
  usaIa: false,
  adjunto: "opcional",
  entrada: z
    .object({
      servicioId: id(),
      fecha: texto(10),
      importe: numero,
      importeMoneda: texto(10),
      vigenciaDias: numero,
      motivo: texto(),
      observaciones: texto(),
      hitos: z
        .array(
          z
            .object({
              texto: z.string().max(200),
              importe: z.string().max(40).optional(),
              moneda: z.string().max(10).optional(),
              porcentaje: z.string().max(10).optional(),
            })
            .strict(),
        )
        .max(30)
        .optional(),
    })
    .strict(),
  async ejecutar({ actor }, { servicioId, hitos, ...datos }, archivo) {
    const cargada = aprobado(
      await armado().cotizaciones.crear(
        actor,
        servicioId,
        escritoDe(datos),
        archivo,
        hitos,
      ),
    );
    return { id: cargada.id, version: cargada.version };
  },
});

/**
 * Lee una cotización con la IA del sistema (H1): recibe las páginas como imágenes
 * (una por fila, hasta cinco) y devuelve los campos de la cotización y los hitos
 * propuestos. No guarda nada. Usa la IA: no se publica por MCP ni al asistente.
 */
export const leerCotizacion = definirOperacion({
  nombre: "servicios.leer_cotizacion",
  descripcion:
    "Lee una cotización (páginas como imágenes) con la IA del sistema y propone la fecha, el importe, la vigencia y los hitos con lo que se cobra en cada uno. No guarda nada: la persona revisa y carga la cotización. Usa la IA del sistema: no se publica por MCP.",
  tipo: "lectura",
  usaIa: true,
  adjuntosPorFila: true,
  entrada: z.object({}).strict(),
  async ejecutar(
    { actor, rol },
    _entrada,
    _adjunto,
    porFila,
  ): Promise<LecturaDeCotizacion | Rechazo> {
    return leerCotizacionDeServicio({
      sesion: { usuarioId: actor.usuarioId, rol },
      imagenes: Object.entries(porFila)
        .sort(([a], [b]) => Number(a) - Number(b))
        .map(([, { bytes }]) => ({ bytes })),
    });
  },
});

export const anularCotizacion = definirOperacion({
  nombre: "servicios.anular_cotizacion",
  descripcion:
    "Anula una cotización (baja lógica, con su documento); su versión no se reutiliza. Pedir confirmación antes.",
  tipo: "destructiva",
  usaIa: false,
  entrada: z.object({ cotizacionId: id() }).strict(),
  async ejecutar({ actor }, { cotizacionId }) {
    await armado().cotizaciones.marcarEliminado(actor, cotizacionId);
    return OK;
  },
});

export const cargarDocumentoDeAlcance = definirOperacion({
  nombre: "servicios.cargar_documento_de_alcance",
  descripcion:
    "Carga un documento de alcance de un servicio (el archivo va como adjunto, es obligatorio).",
  tipo: "escritura",
  usaIa: false,
  adjunto: "opcional",
  entrada: SOLO_SERVICIO,
  async ejecutar({ actor }, { servicioId }, archivo) {
    aprobado(
      await armado().documentosDeAlcance.crear(actor, servicioId, archivo),
    );
    return OK;
  },
});

// ---------------------------------------------------------------- órdenes de compra

const DATOS_DE_ORDEN = {
  servicioId: id(),
  numero: texto(40),
  fecha: texto(10),
  ...IMPORTE_CON_CAMBIO,
  observaciones: texto(),
};

export const cargarOrdenDeCompra = definirOperacion({
  nombre: "servicios.cargar_orden_de_compra",
  descripcion:
    "Carga la orden de compra de un servicio: número, fecha, importe sin IVA con su moneda (y tipo de cambio si es en dólares). El documento es opcional y va como adjunto. Devuelve su id.",
  tipo: "escritura",
  usaIa: false,
  adjunto: "opcional",
  entrada: z.object(DATOS_DE_ORDEN).strict(),
  async ejecutar({ actor }, { servicioId, ...datos }, archivo) {
    const cargada = aprobado(
      await armado().ordenesDeCompra.crear(
        actor,
        servicioId,
        escritoDe(datos),
        archivo,
      ),
    );
    return { id: cargada.id };
  },
});

export const reemplazarOrdenDeCompra = definirOperacion({
  nombre: "servicios.reemplazar_orden_de_compra",
  descripcion:
    "Carga una orden de compra que reemplaza a la vigente: la anterior queda en la historia con sus facturas. Mismos datos que servicios.cargar_orden_de_compra; el documento es opcional.",
  tipo: "escritura",
  usaIa: false,
  adjunto: "opcional",
  entrada: z.object(DATOS_DE_ORDEN).strict(),
  async ejecutar({ actor }, { servicioId, ...datos }, archivo) {
    const cargada = aprobado(
      await armado().ordenesDeCompra.reemplazar(
        actor,
        servicioId,
        escritoDe(datos),
        archivo,
      ),
    );
    return { id: cargada.id };
  },
});

export const ampliarOrdenDeCompra = definirOperacion({
  nombre: "servicios.ampliar_orden_de_compra",
  descripcion:
    "Amplía la orden de compra vigente con un monto adicional sin IVA; si trae nueva fecha de fin, mueve la vigencia del servicio. El documento es opcional.",
  tipo: "escritura",
  usaIa: false,
  adjunto: "opcional",
  entrada: z
    .object({
      ordenId: id(),
      numero: texto(40),
      fecha: texto(10),
      importe: numero,
      importeMoneda: texto(10),
      nuevaFechaFin: texto(10),
      observaciones: texto(),
    })
    .strict(),
  async ejecutar({ actor }, { ordenId, ...datos }, archivo) {
    const cargada = aprobado(
      await armado().ordenesDeCompra.ampliar(
        actor,
        ordenId,
        escritoDe(datos),
        archivo,
      ),
    );
    return { id: cargada.id };
  },
});

export const anularAmpliacionDeOrden = definirOperacion({
  nombre: "servicios.anular_ampliacion_de_orden",
  descripcion:
    "Anula una ampliación de una orden de compra (baja lógica); la fecha de fin no se revierte. Pedir confirmación antes.",
  tipo: "destructiva",
  usaIa: false,
  entrada: z.object({ ampliacionId: id() }).strict(),
  async ejecutar({ actor }, { ampliacionId }) {
    await armado().ordenesDeCompra.anularAmpliacion(actor, ampliacionId);
    return OK;
  },
});

const SOLO_CAMBIO = { cambio: numero, cambioFuente: texto(LARGO_DE_FUENTE) };

export const cambiarTipoDeCambioDeOrden = definirOperacion({
  nombre: "servicios.cambiar_tipo_de_cambio_de_orden",
  descripcion:
    "Completa o cambia el tipo de cambio (pesos por dólar) de una orden de compra ya cargada, con su fuente. Obligatorio si es en dólares; no va si es en pesos.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({ ordenId: id(), ...SOLO_CAMBIO }).strict(),
  async ejecutar({ actor }, { ordenId, ...datos }) {
    aprobado(
      await armado().ordenesDeCompra.guardarTipoDeCambio(
        actor,
        ordenId,
        escritoDe(datos),
      ),
    );
    return OK;
  },
});

export const anularOrdenDeCompra = definirOperacion({
  nombre: "servicios.anular_orden_de_compra",
  descripcion:
    "Anula una orden de compra (baja lógica); se rechaza si tiene facturas vigentes. Pedir confirmación antes.",
  tipo: "destructiva",
  usaIa: false,
  entrada: z.object({ ordenId: id() }).strict(),
  async ejecutar({ actor }, { ordenId }) {
    await armado().ordenesDeCompra.marcarEliminado(actor, ordenId);
    return OK;
  },
});

// ---------------------------------------------------------------- facturas y ajustes

const DATOS_DE_FACTURA = {
  servicioId: id(),
  ...COMPROBANTE,
  ordenCompraId: texto(64),
};

export const cargarFactura = definirOperacion({
  nombre: "servicios.cargar_factura",
  descripcion:
    "Carga una factura de un servicio: letra, punto de venta, número, fecha, vencimiento, importe sin IVA con su moneda (y tipo de cambio si es en dólares), IVA y orden de compra. En un servicio mensual pide el período (periodo, cualquier día del mes). El documento es opcional. Devuelve su id.",
  tipo: "escritura",
  usaIa: false,
  adjunto: "opcional",
  entrada: z
    .object({ ...DATOS_DE_FACTURA, periodo: texto(10), cae: texto(40) })
    .strict(),
  async ejecutar({ actor }, { servicioId, ...datos }, archivo) {
    const cargada = aprobado(
      await armado().facturas.crear(
        actor,
        servicioId,
        escritoDe(datos),
        archivo,
      ),
    );
    return { id: cargada.id };
  },
});

export const cargarAnticipo = definirOperacion({
  nombre: "servicios.cargar_anticipo",
  descripcion:
    "Carga un anticipo: una factura sin período, contra la orden de compra vigente. Mismos datos fiscales e importe que una factura. El documento es opcional. Devuelve su id.",
  tipo: "escritura",
  usaIa: false,
  adjunto: "opcional",
  entrada: z.object(DATOS_DE_FACTURA).strict(),
  async ejecutar({ actor }, { servicioId, ...datos }, archivo) {
    const cargada = aprobado(
      await armado().facturas.crear(
        actor,
        servicioId,
        { ...escritoDe(datos), anticipo: "1" },
        archivo,
      ),
    );
    return { id: cargada.id };
  },
});

export const cambiarTipoDeCambioDeFactura = definirOperacion({
  nombre: "servicios.cambiar_tipo_de_cambio_de_factura",
  descripcion:
    "Completa o cambia el tipo de cambio (pesos por dólar) de una factura ya cargada, con su fuente. Obligatorio si es en dólares; no va si es en pesos.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({ facturaId: id(), ...SOLO_CAMBIO }).strict(),
  async ejecutar({ actor }, { facturaId, ...datos }) {
    aprobado(
      await armado().facturas.guardarTipoDeCambio(
        actor,
        facturaId,
        escritoDe(datos),
      ),
    );
    return OK;
  },
});

export const anularFactura = definirOperacion({
  nombre: "servicios.anular_factura",
  descripcion:
    "Anula una factura (baja lógica, con su documento): su número queda libre. Se rechaza si tiene cobros o notas de crédito. Pedir confirmación antes.",
  tipo: "destructiva",
  usaIa: false,
  entrada: z.object({ facturaId: id() }).strict(),
  async ejecutar({ actor }, { facturaId }) {
    await armado().facturas.marcarEliminado(actor, facturaId);
    return OK;
  },
});

export const cargarAjuste = definirOperacion({
  nombre: "servicios.cargar_ajuste",
  descripcion:
    "Carga una nota de crédito, una nota de débito o una factura adicional de un servicio (ajuste). Las notas piden el comprobante asociado. Con desdeAjusteId se emite el comprobante de un ajuste de facturación aprobado (recargo o descuento) y queda ligado a él. El documento es opcional.",
  tipo: "escritura",
  usaIa: false,
  adjunto: "opcional",
  entrada: z
    .object({
      servicioId: id(),
      ajuste: z.enum(AJUSTES),
      desdeAjusteId: texto(64),
      comprobanteAsociadoId: texto(64),
      ...COMPROBANTE,
    })
    .strict(),
  async ejecutar(
    { actor },
    { servicioId, ajuste, desdeAjusteId, ...datos },
    archivo,
  ) {
    aprobado(
      await armado().ajustes.crear(
        actor,
        servicioId,
        ajuste,
        escritoDe(datos),
        archivo,
        desdeAjusteId === undefined || desdeAjusteId === ""
          ? undefined
          : desdeAjusteId,
      ),
    );
    return OK;
  },
});

export const anularAjuste = definirOperacion({
  nombre: "servicios.anular_ajuste",
  descripcion:
    "Anula una nota de crédito, una de débito o una factura adicional, con el motivo de la anulación. Pedir confirmación antes.",
  tipo: "destructiva",
  usaIa: false,
  entrada: z.object({ ajusteId: id(), motivo: texto(500) }).strict(),
  async ejecutar({ actor }, { ajusteId, ...datos }) {
    aprobado(
      await armado().ajustes.marcarAnulado(actor, ajusteId, escritoDe(datos)),
    );
    return OK;
  },
});

// ---------------------------------------------------------------- ajustes de facturación (recargos y descuentos)

export const proponerAjusteDeFacturacion = definirOperacion({
  nombre: "servicios.proponer_ajuste_de_facturacion",
  descripcion:
    "Propone un recargo o un descuento sobre la facturación de un servicio: clase, concepto, motivo y el importe sin IVA (o cantidad por precio unitario). Queda pendiente hasta que un administrador lo apruebe o lo rechace. El documento es opcional.",
  tipo: "escritura",
  usaIa: false,
  adjunto: "opcional",
  entrada: z
    .object({
      servicioId: id(),
      clase: texto(40),
      concepto: texto(500),
      cantidad: texto(60),
      precioUnitario: texto(40),
      importe: texto(40),
      motivo: texto(),
    })
    .strict(),
  async ejecutar({ actor }, { servicioId, ...datos }, archivo) {
    aprobado(
      await armado().ajustesDeFacturacion.proponer(
        actor,
        servicioId,
        escritoDe(datos),
        archivo,
      ),
    );
    return OK;
  },
});

const SOLO_AJUSTE_DE_FACTURACION = z
  .object({ ajusteDeFacturacionId: id() })
  .strict();

export const aprobarAjusteDeFacturacion = definirOperacion({
  nombre: "servicios.aprobar_ajuste_de_facturacion",
  descripcion:
    "Aprueba un recargo o descuento propuesto. Solo para administradores.",
  tipo: "escritura",
  usaIa: false,
  entrada: SOLO_AJUSTE_DE_FACTURACION,
  async ejecutar({ actor }, { ajusteDeFacturacionId }) {
    await armado().ajustesDeFacturacion.aprobar(actor, ajusteDeFacturacionId);
    return OK;
  },
});

export const rechazarAjusteDeFacturacion = definirOperacion({
  nombre: "servicios.rechazar_ajuste_de_facturacion",
  descripcion:
    "Rechaza un recargo o descuento propuesto, con el motivo del rechazo (obligatorio). Solo para administradores. Pedir confirmación antes.",
  tipo: "destructiva",
  usaIa: false,
  entrada: z
    .object({ ajusteDeFacturacionId: id(), motivo: texto(500) })
    .strict(),
  async ejecutar({ actor }, { ajusteDeFacturacionId, ...datos }) {
    aprobado(
      await armado().ajustesDeFacturacion.rechazar(
        actor,
        ajusteDeFacturacionId,
        escritoDe(datos),
      ),
    );
    return OK;
  },
});

export const anularAjusteDeFacturacion = definirOperacion({
  nombre: "servicios.anular_ajuste_de_facturacion",
  descripcion:
    "Anula un recargo o descuento propuesto que todavía está pendiente; solo quien lo cargó. Pedir confirmación antes.",
  tipo: "destructiva",
  usaIa: false,
  entrada: SOLO_AJUSTE_DE_FACTURACION,
  async ejecutar({ actor }, { ajusteDeFacturacionId }) {
    await armado().ajustesDeFacturacion.anular(actor, ajusteDeFacturacionId);
    return OK;
  },
});

// ---------------------------------------------------------------- cobros

const FILA_DE_RETENCION = z
  .object({
    tipo: texto(40),
    jurisdiccion: texto(40),
    importe: texto(40),
    certificado: texto(80),
  })
  .strict();

export const cobrarFactura = definirOperacion({
  nombre: "servicios.cobrar_factura",
  descripcion:
    "Registra el cobro de una factura: fecha, importe en la moneda de la factura, cuenta donde entra, tipo de cambio si la cuenta es de otra moneda, número de orden de pago y observaciones. Las retenciones van en la lista retenciones (tipo, jurisdicción, importe, certificado). El documento de la orden de pago es opcional y va como adjunto. Para cobrar en una cuenta cartera, cargá chequeFormato (fisico o echeq), chequeNumero, chequeBanco, chequeFechaPago, chequeCuitLibrador opcional y chequeFechaEmision opcional (por defecto la fecha del cobro).",
  tipo: "escritura",
  usaIa: false,
  adjunto: "opcional",
  adjuntosPorFila: true,
  entrada: z
    .object({
      facturaId: id(),
      fecha: texto(10),
      importe: texto(40),
      cuentaId: texto(64),
      tipoDeCambio: texto(40),
      fuenteDelCambio: texto(LARGO_DE_FUENTE),
      ordenPagoNumero: texto(80),
      observaciones: texto(),
      retencion: texto(40),
      retenciones: z.array(FILA_DE_RETENCION).max(50).optional(),
      chequeFormato: texto(10),
      chequeNumero: texto(40),
      chequeBanco: texto(80),
      chequeCuitLibrador: texto(13),
      chequeFechaEmision: texto(10),
      chequeFechaPago: texto(10),
    })
    .strict(),
  async ejecutar(
    { actor },
    { facturaId, retenciones, ...datos },
    archivo,
    certificados,
  ) {
    const filas: Record<string, string> = {};
    (retenciones ?? []).forEach((fila, indice) => {
      for (const [campo, valor] of Object.entries(fila)) {
        if (valor !== undefined) {
          filas[nombreDeFila("retencion", indice, campo)] = valor;
        }
      }
    });
    aprobado(
      await armado().cobros.registrar(
        actor,
        facturaId,
        { ...escritoDe(datos), ...filas },
        archivo,
        certificados,
      ),
    );
    return OK;
  },
});

export const anularCobro = definirOperacion({
  nombre: "servicios.anular_cobro",
  descripcion:
    "Anula un cobro (baja lógica, con el documento de su orden de pago): el saldo de la factura vuelve. Pedir confirmación antes.",
  tipo: "destructiva",
  usaIa: false,
  entrada: z.object({ cobroId: id() }).strict(),
  async ejecutar({ actor }, { cobroId }) {
    await armado().cobros.marcarAnulado(actor, cobroId);
    return OK;
  },
});

// ---------------------------------------------------------------- facturación

export const cambiarModalidadDeFacturacion = definirOperacion({
  nombre: "servicios.cambiar_modalidad_de_facturacion",
  descripcion:
    "Elige o cambia la modalidad de facturación de un servicio. En mensual pide la cuota mensual sin IVA y el mes de inicio (desde); al cambiar se dan de baja las cuotas que tenía.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      servicioId: id(),
      modalidad: texto(40),
      cuota: texto(40),
      desde: texto(10),
    })
    .strict(),
  async ejecutar({ actor }, { servicioId, ...datos }) {
    aprobado(
      await armado().facturacion.cambiarModalidad(
        actor,
        servicioId,
        escritoDe(datos),
      ),
    );
    return OK;
  },
});

export const ajustarCuota = definirOperacion({
  nombre: "servicios.ajustar_cuota",
  descripcion:
    "Registra un ajuste de la cuota mensual de un servicio mensual: la cuota nueva sin IVA y el mes desde el que rige.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({ servicioId: id(), cuota: texto(40), desde: texto(10) })
    .strict(),
  async ejecutar({ actor }, { servicioId, ...datos }) {
    aprobado(
      await armado().facturacion.registrarAjuste(
        actor,
        servicioId,
        escritoDe(datos),
      ),
    );
    return OK;
  },
});

// ---------------------------------------------------------------- lecturas

export const cotizacionDelDia = definirOperacion({
  nombre: "tipo_de_cambio.cotizacion_del_dia",
  descripcion:
    "Trae la cotización del dólar del día (billete o divisa) para cargar el tipo de cambio de un comprobante: valor listo para el campo, fecha y fuente. Devuelve null si no se pudo traer.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object({ fuente: z.enum(["billete", "divisa"]) }).strict(),
  async ejecutar(_llamador, { fuente }) {
    const cotizacion = await cotizacionDolar(fuente);
    return cotizacion === null
      ? null
      : {
          valor: new Intl.NumberFormat("es-AR", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 4,
            useGrouping: false,
          }).format(cotizacion.valor),
          fecha: cotizacion.fecha,
          fuente: cotizacion.fuente,
        };
  },
});

export const listarServicios = definirOperacion({
  nombre: "servicios.listar",
  descripcion:
    "Lista los servicios (lo que muestran el tablero y la tabla de Servicios) con su etapa, días en ella, cliente, responsable, importe y el aviso más urgente. Filtros: ver (activos, cerrados o todos), buscar, clienteId, responsable, tipo y, para los cerrados, el período (desde y hasta, aaaa-mm). Devuelve también las opciones de cada filtro.",
  tipo: "lectura",
  usaIa: false,
  entrada: z
    .object({
      ver: z.enum(["activos", "cerrados", "todos"]).optional(),
      buscar: texto(200),
      clienteId: texto(64),
      responsable: texto(64),
      tipo: texto(64),
      desde: texto(7),
      hasta: texto(7),
      mes: texto(7),
    })
    .strict(),
  async ejecutar(_llamador, entrada) {
    const { servicios, opciones } = await listadoDeLaPantalla(
      filtrosDe(entrada),
    );
    return {
      servicios: servicios.map(({ enlace: _enlace, aviso, ...servicio }) => ({
        ...servicio,
        aviso:
          aviso === null
            ? null
            : (({ enlace: _aviso, ...resto }) => resto)(aviso),
      })),
      opciones,
    };
  },
});

export const verServicio = definirOperacion({
  nombre: "servicios.ver",
  descripcion:
    "Trae todo lo de un servicio en una sola salida: datos, etapa e historial, sitios, cotizaciones, documentos de alcance, órdenes de compra con su saldo, facturas, cobranza y avance, ajustes y ajustes de facturación, facturación, hitos y recursos, vencimientos y sucesos.",
  tipo: "lectura",
  usaIa: false,
  entrada: SOLO_SERVICIO,
  async ejecutar(_llamador, { servicioId }) {
    const a = armado();
    const servicio = await a.servicios.ver(servicioId);
    const [
      cotizaciones,
      documentosDeAlcance,
      ordenesDeCompra,
      facturas,
      cobranza,
      avance,
      ajustes,
      ajustesDeFacturacion,
      facturacion,
      planificacion,
      vencimientos,
      sucesos,
    ] = await Promise.all([
      a.cotizaciones.listar(servicioId),
      a.documentosDeAlcance.listar(servicioId),
      a.ordenesDeCompra.listar(servicioId),
      a.facturas.listar(servicioId),
      a.cobros.cobranza(servicioId),
      a.cobros.avance(servicioId),
      a.ajustes.listar(servicioId),
      a.ajustesDeFacturacion.listar(servicioId),
      a.facturacion.ver(servicioId),
      a.planificacion.ver(servicioId),
      a.vencimientos.ver(servicioId),
      a.sucesos.listar(servicioId),
    ]);
    return aPlano({
      servicio,
      cotizaciones,
      documentosDeAlcance,
      ordenesDeCompra,
      facturas,
      cobranza,
      avance,
      ajustes,
      ajustesDeFacturacion,
      facturacion,
      planificacion,
      vencimientos,
      sucesos,
    });
  },
});

export const servicioPorCobrar = definirOperacion({
  nombre: "servicios.por_cobrar",
  descripcion:
    "Lista las facturas con saldo por cobrar (lo que muestra «Por cobrar»), por vencimiento o por la columna que se pida (orden: vencimiento, factura, servicio, cliente; direccion: asc o desc), con lo vencido y los saldos por moneda. Filtros: cliente (id) y vencidos (solo lo vencido).",
  tipo: "lectura",
  usaIa: false,
  entrada: z
    .object({
      orden: z
        .enum(["vencimiento", "factura", "servicio", "cliente"])
        .optional(),
      direccion: z.enum(["asc", "desc"]).optional(),
      cliente: texto(64),
      vencidos: z.union([z.boolean(), z.string().max(2)]).optional(),
    })
    .strict(),
  async ejecutar(_llamador, { vencidos, ...resto }) {
    const porCobrar = await armado().cobros.porCobrar({
      ...resto,
      ...(vencidos === true || vencidos === "1" ? { vencidos: "1" } : {}),
    });
    return aPlano(porCobrar);
  },
});

// ---------------------------------------------------------------- sucesos

export const registrarSuceso = definirOperacion({
  nombre: "servicios.registrar_suceso",
  descripcion:
    "Carga un suceso (una observación o situación con fecha y tipo) de un cliente: de uno de sus servicios si se pasa servicioId, o suelto del cliente si no. Pide el id del cliente; el servicio tiene que ser de ese cliente y estar en una etapa que admita sucesos.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      clienteId: id(),
      servicioId: id().optional(),
      fecha: texto(10),
      texto: texto(),
      tipo: texto(40),
    })
    .strict(),
  async ejecutar({ actor }, { clienteId, servicioId, ...datos }) {
    aprobado(
      await armado().sucesos.crear(
        actor,
        { clienteId, servicioId: servicioId ?? null },
        escritoDe(datos),
      ),
    );
    return OK;
  },
});

export const anularSuceso = definirOperacion({
  nombre: "servicios.anular_suceso",
  descripcion:
    "Anula un suceso (baja lógica) con su motivo. Se indica de dónde es con servicioId (el de un servicio) o con clienteId (una situación suelta de ese cliente), uno solo de los dos. Pedir confirmación antes.",
  tipo: "destructiva",
  usaIa: false,
  entrada: z
    .object({
      sucesoId: id(),
      servicioId: id().optional(),
      clienteId: id().optional(),
      motivo: texto(),
    })
    .strict(),
  async ejecutar({ actor }, { sucesoId, servicioId, clienteId, motivo }) {
    if ((servicioId === undefined) === (clienteId === undefined)) {
      throw new RechazoPorCampos({
        _: "Indicá servicioId o clienteId, uno solo.",
      });
    }
    const origen =
      servicioId !== undefined
        ? { servicioId }
        : { clienteId: clienteId as string };
    aprobado(
      await armado().sucesos.marcarAnulado(
        actor,
        origen,
        sucesoId,
        escritoDe({ motivo }),
      ),
    );
    return OK;
  },
});

// ---------------------------------------------------------------- hitos

export const cargarHito = definirOperacion({
  nombre: "servicios.cargar_hito",
  descripcion:
    "Agrega un hito (un paso a cumplir) al final de la lista de un servicio. Pide el id del servicio y el texto del hito.",
  tipo: "escritura",
  usaIa: false,
  entrada: conCampos(CAMPOS_DE_HITO, { servicioId: id() }),
  async ejecutar({ actor }, { servicioId, ...datos }) {
    aprobado(
      await armado().planificacion.crearHito(
        actor,
        servicioId,
        escritoDeCampos(CAMPOS_DE_HITO, datos),
      ),
    );
    return OK;
  },
});

export const editarHito = definirOperacion({
  nombre: "servicios.editar_hito",
  descripcion:
    "Cambia el texto de un hito que todavía no está realizado. Pide el id del hito.",
  tipo: "escritura",
  usaIa: false,
  entrada: conCampos(CAMPOS_DE_HITO, { hitoId: id() }),
  async ejecutar({ actor }, { hitoId, ...datos }) {
    aprobado(
      await armado().planificacion.guardarHito(
        actor,
        hitoId,
        escritoDeCampos(CAMPOS_DE_HITO, datos),
      ),
    );
    return OK;
  },
});

const SOLO_HITO = z.object({ hitoId: id() }).strict();

export const quitarHito = definirOperacion({
  nombre: "servicios.quitar_hito",
  descripcion:
    "Quita un hito de la lista de un servicio (baja lógica); no se puede si ya está realizado. Pedir confirmación antes.",
  tipo: "destructiva",
  usaIa: false,
  entrada: SOLO_HITO,
  async ejecutar({ actor }, { hitoId }) {
    await armado().planificacion.marcarEliminadoHito(actor, hitoId);
    return OK;
  },
});

export const marcarHito = definirOperacion({
  nombre: "servicios.marcar_hito",
  descripcion:
    "Tilda un hito como realizado (con la fecha de hoy y quien lo tilda) o lo destilda, según realizado sea verdadero o falso.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({ hitoId: id(), realizado: z.boolean() }).strict(),
  async ejecutar({ actor }, { hitoId, realizado }) {
    await armado().planificacion.cambiarRealizadoDeHito(
      actor,
      hitoId,
      realizado,
    );
    return OK;
  },
});

export const destildarHitoConMotivo = definirOperacion({
  nombre: "servicios.destildar_hito_con_motivo",
  descripcion:
    "Destilda un hito realizado y deja el motivo como observación del servicio (un suceso con la fecha de hoy). Pide el servicio, su cliente, el hito, el texto del hito y el motivo.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      servicioId: id(),
      clienteId: id(),
      hitoId: id(),
      texto: texto(500),
      motivo: texto(),
    })
    .strict(),
  async ejecutar(
    { actor },
    { servicioId, clienteId, hitoId, texto: hito, motivo },
  ) {
    const hoy = new Date().toLocaleDateString("en-CA", {
      timeZone: "America/Argentina/Buenos_Aires",
    });
    await armado().planificacion.cambiarRealizadoDeHito(actor, hitoId, false);
    await armado().sucesos.crear(
      actor,
      { clienteId, servicioId },
      {
        fecha: hoy,
        texto: `Hito "${hito ?? ""}" destildado: ${(motivo ?? "").trim()}`,
        tipo: "observacion",
      },
    );
    return OK;
  },
});

export const ordenarHito = definirOperacion({
  nombre: "servicios.ordenar_hito",
  descripcion:
    "Sube o baja un hito un lugar en la lista (sentido: subir o bajar); no se puede si ya está realizado.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({ hitoId: id(), sentido: z.enum(["subir", "bajar"]) })
    .strict(),
  async ejecutar({ actor }, { hitoId, sentido }) {
    await armado().planificacion.cambiarOrdenDeHito(actor, hitoId, sentido);
    return OK;
  },
});

const CON_PLANTILLA = z
  .object({ servicioId: id(), plantilla: texto(64) })
  .strict();

export const aplicarPlantillaDeHitos = definirOperacion({
  nombre: "servicios.aplicar_plantilla_de_hitos",
  descripcion:
    "Copia al final de los hitos de un servicio los de la plantilla elegida (plantilla es su id). Quedan como hitos propios: cambiar la plantilla después no los toca.",
  tipo: "escritura",
  usaIa: false,
  entrada: CON_PLANTILLA,
  async ejecutar({ actor }, { servicioId, plantilla }) {
    await armado().planificacion.crearHitosDePlantilla(
      actor,
      servicioId,
      plantilla ?? "",
    );
    return OK;
  },
});

// ---------------------------------------------------------------- recursos

export const aplicarPlantillaDeRecursos = definirOperacion({
  nombre: "servicios.aplicar_plantilla_de_recursos",
  descripcion:
    "Copia al final de los recursos de un servicio los de la plantilla elegida (plantilla es su id), sin fechas. Quedan como recursos propios: cambiar la plantilla después no los toca.",
  tipo: "escritura",
  usaIa: false,
  entrada: CON_PLANTILLA,
  async ejecutar({ actor }, { servicioId, plantilla }) {
    await armado().planificacion.crearRecursosDePlantilla(
      actor,
      servicioId,
      plantilla ?? "",
    );
    return OK;
  },
});

export const cargarRecurso = definirOperacion({
  nombre: "servicios.cargar_recurso",
  descripcion:
    "Agrega un recurso (persona, equipo o material) a un servicio: tipo, descripción, cantidad y fechas desde y hasta. Pide el id del servicio.",
  tipo: "escritura",
  usaIa: false,
  entrada: conCampos(CAMPOS_DE_RECURSO, { servicioId: id() }),
  async ejecutar({ actor }, { servicioId, ...datos }) {
    aprobado(
      await armado().planificacion.crearRecurso(
        actor,
        servicioId,
        escritoDeCampos(CAMPOS_DE_RECURSO, datos),
      ),
    );
    return OK;
  },
});

export const editarRecurso = definirOperacion({
  nombre: "servicios.editar_recurso",
  descripcion:
    "Cambia los datos de un recurso de un servicio, con las mismas reglas del alta. Pide el id del recurso.",
  tipo: "escritura",
  usaIa: false,
  entrada: conCampos(CAMPOS_DE_RECURSO, { recursoId: id() }),
  async ejecutar({ actor }, { recursoId, ...datos }) {
    aprobado(
      await armado().planificacion.guardarRecurso(
        actor,
        recursoId,
        escritoDeCampos(CAMPOS_DE_RECURSO, datos),
      ),
    );
    return OK;
  },
});

export const quitarRecurso = definirOperacion({
  nombre: "servicios.quitar_recurso",
  descripcion:
    "Quita un recurso de la lista de un servicio (baja lógica). Pedir confirmación antes.",
  tipo: "destructiva",
  usaIa: false,
  entrada: z.object({ recursoId: id() }).strict(),
  async ejecutar({ actor }, { recursoId }) {
    await armado().planificacion.marcarEliminadoRecurso(actor, recursoId);
    return OK;
  },
});

// ---------------------------------------------------------------- vencimientos

export const cotizarRenovacion = definirOperacion({
  nombre: "servicios.cotizar_renovacion",
  descripcion:
    "Cotiza la renovación de un vencimiento pendiente: crea el servicio nuevo que la cubre y devuelve su id (servicioId).",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({ vencimientoId: id() }).strict(),
  async ejecutar({ actor }, { vencimientoId }) {
    const { servicioId } = await armado().vencimientos.renovar(
      actor,
      vencimientoId,
    );
    return { servicioId };
  },
});

export const cargarVencimiento = definirOperacion({
  nombre: "servicios.cargar_vencimiento",
  descripcion:
    "Carga a mano un vencimiento de un servicio: fecha en que vence y descripción. Pide el id del servicio.",
  tipo: "escritura",
  usaIa: false,
  entrada: conCampos(CAMPOS_DE_VENCIMIENTO, { servicioId: id() }),
  async ejecutar({ actor }, { servicioId, ...datos }) {
    aprobado(
      await armado().vencimientos.crear(
        actor,
        servicioId,
        escritoDeCampos(CAMPOS_DE_VENCIMIENTO, datos),
      ),
    );
    return OK;
  },
});

export const corregirFechaDeVencimiento = definirOperacion({
  nombre: "servicios.corregir_fecha_de_vencimiento",
  descripcion:
    "Corrige la fecha de un vencimiento que todavía está pendiente. Pide el id del vencimiento y la fecha nueva.",
  tipo: "escritura",
  usaIa: false,
  entrada: conCampos(CAMPOS_DE_FECHA, { vencimientoId: id() }),
  async ejecutar({ actor }, { vencimientoId, ...datos }) {
    aprobado(
      await armado().vencimientos.cambiarFecha(
        actor,
        vencimientoId,
        escritoDeCampos(CAMPOS_DE_FECHA, datos),
      ),
    );
    return OK;
  },
});

export const descartarVencimiento = definirOperacion({
  nombre: "servicios.descartar_vencimiento",
  descripcion:
    "Descarta un vencimiento pendiente, con su motivo. Pedir confirmación antes.",
  tipo: "destructiva",
  usaIa: false,
  entrada: conCampos(CAMPOS_DE_DESCARTE, { vencimientoId: id() }),
  async ejecutar({ actor }, { vencimientoId, ...datos }) {
    aprobado(
      await armado().vencimientos.marcarDescartado(
        actor,
        vencimientoId,
        escritoDeCampos(CAMPOS_DE_DESCARTE, datos),
      ),
    );
    return OK;
  },
});

// ---------------------------------------------------------------- camiones del servicio

/** Los datos de un camión nuevo, dado de alta en la misma fila: los del catálogo, menos el cliente (es el del servicio). */
const CAMPOS_DE_CAMION_NUEVO = camposDe(CAMIONES).filter(
  ([nombre]) => nombre !== "clienteId",
);

/** El valor de `camionId` que pide dar de alta un camión nuevo con los datos de la entrada. */
const CAMION_NUEVO = "nuevo";

export const cargarCamion = definirOperacion({
  nombre: "servicios.cargar_camion",
  descripcion:
    "Agrega al servicio un camión del padrón del cliente (camionId es su id), con las cuatro inspecciones. Con camionId igual a «nuevo» da de alta antes el camión con los datos del catálogo de camiones (patente, marca, año, capacidad, etc.) y lo agrega.",
  tipo: "escritura",
  usaIa: false,
  entrada: conCampos(CAMPOS_DE_CAMION_NUEVO, {
    servicioId: id(),
    camionId: texto(64),
  }),
  async ejecutar({ actor }, { servicioId, camionId, ...datos }) {
    let elegido = camionId ?? "";
    if (elegido === CAMION_NUEVO) {
      const { clienteId, editable } =
        await armado().camionesDelServicio.ver(servicioId);
      // Fuera de etapa no se da de alta nada: agregar rechaza con su error.
      if (editable) {
        const creado = aprobado(
          await armado().abm.crear(actor, CAMIONES, {
            ...escritoDeCampos(CAMPOS_DE_CAMION_NUEVO, datos),
            clienteId,
          }),
        );
        elegido = creado.registro.valor.id;
      }
    }
    aprobado(
      await armado().camionesDelServicio.agregar(actor, servicioId, elegido),
    );
    return OK;
  },
});

export const cambiarInspeccionesDeCamion = definirOperacion({
  nombre: "servicios.cambiar_inspecciones_de_camion",
  descripcion:
    "Deja tildadas exactamente las inspecciones indicadas en un camión del servicio (camionDelServicioId es el id de la fila del camión en el servicio, no el del padrón).",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      camionDelServicioId: id(),
      inspecciones: z.array(z.string().max(80)).max(50),
    })
    .strict(),
  async ejecutar({ actor }, { camionDelServicioId, inspecciones }) {
    await armado().camionesDelServicio.cambiarInspecciones(
      actor,
      camionDelServicioId,
      inspecciones,
    );
    return OK;
  },
});

export const quitarCamion = definirOperacion({
  nombre: "servicios.quitar_camion",
  descripcion:
    "Quita un camión del servicio (sigue en el padrón del cliente). camionDelServicioId es el id de la fila del camión en el servicio. Pedir confirmación antes.",
  tipo: "destructiva",
  usaIa: false,
  entrada: z.object({ camionDelServicioId: id() }).strict(),
  async ejecutar({ actor }, { camionDelServicioId }) {
    await armado().camionesDelServicio.quitar(actor, camionDelServicioId);
    return OK;
  },
});

export const OPERACIONES_DE_SERVICIOS: readonly Operacion[] = [
  crearServicio,
  crearTipoDeServicio,
  crearClienteEnLinea,
  editarServicio,
  editarPlanificacion,
  darDeBajaServicio,
  cambiarEstadoDeServicio,
  guardarSitiosDeServicio,
  cargarCotizacion,
  leerCotizacion,
  anularCotizacion,
  cargarDocumentoDeAlcance,
  cargarOrdenDeCompra,
  reemplazarOrdenDeCompra,
  ampliarOrdenDeCompra,
  anularAmpliacionDeOrden,
  cambiarTipoDeCambioDeOrden,
  anularOrdenDeCompra,
  cargarFactura,
  cargarAnticipo,
  cambiarTipoDeCambioDeFactura,
  anularFactura,
  cargarAjuste,
  anularAjuste,
  proponerAjusteDeFacturacion,
  aprobarAjusteDeFacturacion,
  rechazarAjusteDeFacturacion,
  anularAjusteDeFacturacion,
  cobrarFactura,
  anularCobro,
  cambiarModalidadDeFacturacion,
  ajustarCuota,
  cotizacionDelDia,
  listarServicios,
  verServicio,
  servicioPorCobrar,
  registrarSuceso,
  anularSuceso,
  cargarHito,
  editarHito,
  quitarHito,
  marcarHito,
  destildarHitoConMotivo,
  ordenarHito,
  aplicarPlantillaDeHitos,
  aplicarPlantillaDeRecursos,
  cargarRecurso,
  editarRecurso,
  quitarRecurso,
  cotizarRenovacion,
  cargarVencimiento,
  corregirFechaDeVencimiento,
  descartarVencimiento,
  cargarCamion,
  cambiarInspeccionesDeCamion,
  quitarCamion,
];
