/**
 * Los cobros de las facturas de un servicio (F2-07, ADR 0037). Un cobro es
 * siempre de una factura; no existen cobros sin factura. La regla de saldo y el
 * tipo de cambio son los de los pagos de egresos (`saldo.ts`, F2-09). La orden
 * de pago del cliente (número y documento, los dos opcionales; F3-04) se guarda
 * y se da de baja como el documento de una orden de compra.
 *
 * - El importe y la retención están en la **moneda de la factura** y los dos
 *   cancelan deuda; solo el importe entra a la cuenta (si es de otra moneda, a
 *   un tipo de cambio cargado a mano ese día).
 * - `registrar` toma la fila del servicio antes de leer el saldo, así dos cobros
 *   a la vez no pasan del total, ni un cobro se cruza con la anulación de la
 *   factura. Corre entero en una transacción; la auditoría la deja el repositorio.
 * - Registrar y anular, en cualquier etapa del servicio menos «Cerrado»
 *   (`DOM-0018`). Un cobro que deja saldada la última factura de un servicio
 *   «Finalizado» lo pasa a «Cerrado» en la misma transacción (F3-01).
 * - *Cobrada* no se guarda: es saldo cero. Lo que se muestra sale ya escrito
 *   (importes, fechas): `app` no importa el dominio salvo por tipos.
 * - Lo que la persona corrige vuelve por campo, no se lanza. `DOM-0009` si la
 *   factura o el cobro no existen o están dados de baja.
 * - La factura adicional y la nota de débito se cobran igual que una factura;
 *   la nota de crédito no se cobra (`DOM-0046`): baja el saldo de su asociado
 *   (F6-03, ADR 0050).
 */

import { z } from "zod";
import { leerCheque, traeDatosDeCheque } from "../../dominio/bancos/cheques.ts";
import type { Actor } from "../../dominio/compartido/actor.ts";
import {
  crearAuditable,
  marcarEliminado,
} from "../../dominio/compartido/auditable.ts";
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import {
  esJurisdiccion,
  nombreDeJurisdiccion,
} from "../../dominio/compartido/fiscal.ts";
import { identificadorDesde } from "../../dominio/compartido/identificador.ts";
import {
  crearImporte,
  formatearImporte,
  formatearValorTipoDeCambio,
  type Importe,
  type Moneda,
  parsearImporte,
} from "../../dominio/compartido/importe.ts";
import {
  diferenciaEnDias,
  type FechaHora,
  formatearISO,
} from "../../dominio/compartido/reloj.ts";
import { pagar, sumarEnMoneda } from "../../dominio/compartido/saldo.ts";
import {
  type AvanceEnMoneda,
  avancePorMoneda,
  sumaPorMoneda,
} from "../../dominio/servicios/avance.ts";
import { estaCobrada, facturadoNeto } from "../../dominio/servicios/cobro.ts";
import { tieneSaldo } from "../../dominio/servicios/comprobante.ts";
import {
  esTipoDeRetencion,
  llevaJurisdiccion,
  nombreDeTipoDeRetencion,
  sumaDeRetenciones,
} from "../../dominio/servicios/retenciones.ts";
import type { Factura } from "../../puertos/repositorios/facturas.ts";
import type {
  RepositoriosEnTransaccion,
  Transaccional,
} from "../../puertos/repositorios/transaccion.ts";
import {
  type ErroresPorCampo,
  nombresDeActores,
  type OpcionesPorCampo,
  parametrosDe,
} from "../abm/abm.ts";
import {
  type CamposAbm,
  diaConBarras,
  type Escrito,
  errorDeFecha,
} from "../abm/definicion.ts";
import {
  filasEscritas,
  MAXIMO_DE_RETENCIONES,
  nombreDeFila,
} from "../compartido/filas-escritas.ts";
import {
  aFechaHora,
  atrasoDe,
  camposDeMovimiento,
  cuentaElegible,
  cuentasActivas,
  estaVencido,
  MENSAJE_CUENTA,
  MENSAJE_IMPORTE_ILEGIBLE,
  mensajeDeSaldo,
  monedaDe,
  movimientoEnCuenta,
  type TextosDeSaldo,
} from "../compartido/movimientos.ts";
import { ordenarPor } from "../compartido/orden.ts";
import type {
  ArchivoSubido,
  DependenciasDeAdjuntos,
} from "../documentos/documentos.ts";
import { exigirRol } from "../usuarios/reglas.ts";
import { cambiarPorCausa, cerrarSiEstaCobrado, exigirEtapa } from "./ciclo.ts";
import {
  comprobanteDe,
  conCobrosDe,
  conSusCobros,
  type FacturaConCobros,
} from "./cobranza.ts";
import {
  bajaDeAdjuntoOpcional,
  type DocumentoListado,
  documentosListados,
  guardarAdjuntoOpcional,
  validarAdjuntoOpcional,
} from "./comprobantes.ts";
import { cuentasDeAjustes } from "./cuentas-de-ajustes.ts";
import { totalConAmpliaciones } from "./ordenes-de-compra.ts";
import {
  ROLES_QUE_ESCRIBEN_SERVICIOS,
  servicioVigente,
  servicioVigenteBloqueado,
} from "./servicios.ts";

const MAXIMO_OBSERVACIONES = 1000;

const MAXIMO_ORDEN_PAGO = 40;

const MENSAJE_RETENCION_ILEGIBLE =
  "Escribí la retención con coma para los decimales y, si querés, punto para los miles (por ejemplo 210,00), o dejala vacía.";

/** Error del formulario entero (`_`): guardar solo las filas que entran dejaría el cobro incompleto. */
export const MENSAJE_DEMASIADAS_RETENCIONES = `Un cobro admite hasta ${MAXIMO_DE_RETENCIONES} retenciones: quitá las que sobran. No se registró el cobro.`;

const TEXTOS: TextosDeSaldo = {
  verbo: "cobrar",
  deuda: "la factura",
  deLaDeuda: "de la factura",
};

const esquemaId = z.uuid();

/** Un importe de centavos en la moneda de `como`. */
const importeDeCentavos = (centavos: bigint, como: Importe<Moneda>) =>
  crearImporte(centavos, como.moneda);

type Dependencias = DependenciasDeAdjuntos & {
  readonly transaccional: Transaccional;
};

type ResultadoDeCobro =
  | { readonly ok: true }
  | { readonly ok: false; readonly errores: ErroresPorCampo };

/** Una retención de un cobro, lista para mostrarse. */
export type RetencionVisible = {
  /** `IVA`, `Ingresos Brutos · Catamarca`... */
  readonly tipo: string;
  readonly importe: string;
  /** Vacío si no se cargó. */
  readonly certificado: string;
  readonly documento: DocumentoListado | null;
};

/** El prefijo de los controles de cada retención del formulario de cobro. */
export const PREFIJO_DE_RETENCION = "retencion";

/** Un cobro de la lista de una factura, listo para mostrarse. */
export type CobroVisible = {
  readonly id: string;
  /** dd/mm/aaaa. */
  readonly fecha: string;
  /** Días entre la fecha de la factura y la del cobro: se calculan, no se guardan. */
  readonly dias: string;
  readonly importe: string;
  /** Vacío si no hubo. */
  readonly retencion: string;
  /** Las retenciones por tipo y con certificado (B1); vacío en un cobro viejo. */
  readonly retenciones: readonly RetencionVisible[];
  /** Hay retención pero no se cargó su detalle (un cobro anterior a B1): «Retención (sin detalle)». */
  readonly retencionSinDetalle: boolean;
  readonly cuenta: string;
  /** Lo que entró a la cuenta, en su moneda. */
  readonly entrada: string;
  /** `1.184,25 · BNA vendedor`; vacío si no hubo tipo de cambio. */
  readonly cambio: string;
  /** Vacío si no hubo. */
  readonly ordenPagoNumero: string;
  readonly ordenPagoDocumento: DocumentoListado | null;
  readonly observaciones: string;
  /** El email de quien lo cargó, o el nombre del proceso. */
  readonly quien: string;
};

/** Una factura con lo cobrado, lo retenido y lo que falta. */
export type CobranzaDeFactura = {
  readonly facturaId: string;
  /** Con IVA. */
  readonly total: string;
  readonly cobrado: string;
  readonly retenido: string;
  readonly saldo: string;
  /** El saldo es cero. */
  readonly cobrada: boolean;
  readonly cobros: readonly CobroVisible[];
};

/** El avance en una moneda, todo escrito. */
export type LineaDeAvance = {
  readonly moneda: Moneda;
  /** De las órdenes de compra, sin IVA. */
  readonly total: string;
  /** De las facturas, con IVA. */
  readonly facturado: string;
  /** Importes más retenciones. */
  readonly cobrado: string;
  /** Facturado menos cobrado. */
  readonly pendiente: string;
};

/** Lo que debe un cliente, por moneda y ya escrito: todo y, de eso, lo vencido. */
export type Deuda = {
  readonly saldos: readonly string[];
  readonly vencidos: readonly string[];
};

type FacturaPorCobrar = Awaited<ReturnType<typeof facturasPorCobrar>>[number];

/** Las columnas por las que se ordena *Por cobrar*; la primera es el orden por defecto. */
const COLUMNAS_POR_COBRAR = [
  "vencimiento",
  "factura",
  "servicio",
  "cliente",
] as const;

const CLAVE_DE_ORDEN: Readonly<
  Record<
    (typeof COLUMNAS_POR_COBRAR)[number],
    (pendiente: FacturaPorCobrar) => string
  >
> = {
  vencimiento: ({ factura }) => factura.valor.vencimiento,
  factura: ({ factura }) => factura.valor.numero,
  servicio: ({ servicioCodigo }) => servicioCodigo,
  cliente: ({ cliente }) => cliente,
};

/** Una fila de *Por cobrar*, con todo escrito para mostrarse. */
export type FilaPorCobrar = {
  readonly facturaId: string;
  readonly servicioId: string;
  /** El código del servicio: `SRV-2026-014`. */
  readonly servicio: string;
  readonly cliente: string;
  readonly numero: string;
  /** dd/mm/aaaa. */
  readonly vencimiento: string;
  readonly total: string;
  readonly saldo: string;
  /** `10 días`, o vacío si no está vencida. */
  readonly atraso: string;
  /** El documento de la factura, si se subió uno. */
  readonly documentoId: string | null;
};

export type CasosUsoCobros = {
  /** Cada factura vigente del servicio con su cobranza, la más nueva primero. */
  cobranza(servicioId: string): Promise<readonly CobranzaDeFactura[]>;
  /** El avance del servicio y de cada una de sus órdenes de compra (por id), por moneda y sin convertir. */
  avance(servicioId: string): Promise<{
    readonly servicio: readonly LineaDeAvance[];
    readonly ordenes: Readonly<Record<string, readonly LineaDeAvance[]>>;
  }>;
  /** Lo que hace falta para cobrar una factura: su servicio, su número, lo que falta cobrar y el formulario. */
  formulario(facturaId: string): Promise<{
    readonly servicioId: string;
    readonly numero: string;
    readonly saldo: string;
    readonly campos: CamposAbm;
    readonly elegibles: OpcionesPorCampo;
    readonly escrito: Escrito;
  }>;
  /** Las facturas con saldo, por vencimiento o por la columna que se pida, y lo que queda por cobrar en cada moneda. */
  porCobrar(parametros: Readonly<Record<string, unknown>>): Promise<{
    readonly orden: (typeof COLUMNAS_POR_COBRAR)[number];
    readonly direccion: "asc" | "desc";
    readonly filas: readonly FilaPorCobrar[];
    readonly saldos: readonly string[];
    /** Los clientes con algo pendiente, para el filtro. */
    readonly clientes: readonly {
      readonly valor: string;
      readonly texto: string;
    }[];
    /** El cliente elegido (su id) o vacío: todos. */
    readonly clienteId: string;
    readonly soloVencidos: boolean;
  }>;
  /** Las facturas con saldo de un cliente, por vencimiento, y lo que debe. */
  deudaDeCliente(
    clienteId: string,
  ): Promise<Deuda & { readonly filas: readonly FilaPorCobrar[] }>;
  /** Lo que debe cada cliente con algo pendiente, por su id. */
  deudaPorCliente(): Promise<ReadonlyMap<string, Deuda>>;
  /** El total con IVA y lo que falta cobrar de todas las facturas de un servicio, por moneda. */
  totalesDeFacturas(servicioId: string): Promise<{
    readonly totales: readonly string[];
    readonly saldos: readonly string[];
  }>;
  /**
   * `archivo`: el documento de la orden de pago del cliente, si se eligió uno.
   * `certificados`: el PDF de cada retención por su número de fila
   * (`retencion.<n>.…`), si se eligió.
   */
  registrar(
    actor: Actor,
    facturaId: string,
    escrito: Escrito,
    archivo?: ArchivoSubido | null,
    certificados?: Readonly<Record<number, ArchivoSubido>>,
  ): Promise<ResultadoDeCobro>;
  /** La anula (baja lógica, con el documento de su orden de pago): el saldo vuelve. */
  marcarAnulado(
    actor: Actor,
    cobroId: string,
    rechazoDeCheque?: string,
  ): Promise<void>;
};

function camposDeCobro(moneda: Moneda): CamposAbm {
  return camposDeMovimiento(moneda).flatMap((campo) =>
    campo[0] === "importe"
      ? [campo]
      : campo[0] === "observaciones"
        ? [
            [
              "ordenPagoNumero",
              {
                tipo: "texto",
                etiqueta: "Número de la orden de pago del cliente (opcional)",
                opcional: true,
              },
            ] as const,
            campo,
          ]
        : [campo],
  );
}

async function facturaVigente(
  repos: RepositoriosEnTransaccion,
  id: string,
): Promise<Factura> {
  const factura = esquemaId.safeParse(id).success
    ? await repos.facturas.buscarPorId(id)
    : null;
  if (factura === null || factura.eliminadoEn !== undefined) {
    throw nuevoError(catalogo.DOM_0009, { entidad: "Factura", id });
  }
  if (!tieneSaldo(comprobanteDe(factura))) {
    throw nuevoError(catalogo.DOM_0046, { id });
  }
  return factura;
}

/** El comprobante con sus cobros y su saldo, con las notas de crédito de su servicio restadas. */
async function conSuSaldo(
  repos: RepositoriosEnTransaccion,
  factura: Factura,
): Promise<FacturaConCobros> {
  const conSaldo = (
    await conCobrosDe(
      repos,
      await repos.facturas.listarDe(factura.valor.servicioId),
    )
  ).find((uno) => uno.factura.valor.id === factura.valor.id);
  if (conSaldo === undefined) {
    throw nuevoError(catalogo.DOM_0009, {
      entidad: "Factura",
      id: factura.valor.id,
    });
  }
  return conSaldo;
}

/** La factura vigente, con la fila de su servicio tomada hasta el fin de la transacción. */
async function facturaVigenteBloqueada(
  repos: RepositoriosEnTransaccion,
  id: string,
): Promise<Factura> {
  const { servicioId } = (await facturaVigente(repos, id)).valor;
  await servicioVigenteBloqueado(repos, servicioId);
  return facturaVigente(repos, id);
}

/** Las facturas vigentes con saldo, con su servicio y su cliente, por vencimiento: las que lista *Por cobrar* y suma el tablero (F2-10). */
export async function facturasPorCobrar(
  repos: RepositoriosEnTransaccion,
  clienteId?: string,
) {
  const vigentes = await repos.facturas.vigentesConServicio(clienteId);
  const cobros = await repos.cobros.listarDe(
    vigentes.map(({ factura }) => factura.valor.id),
  );
  const conSaldo = conSusCobros(
    vigentes.map(({ factura }) => factura),
    cobros,
  );
  return vigentes.flatMap((vigente) =>
    conSaldo
      .filter(
        ({ factura, saldo }) =>
          factura.valor.id === vigente.factura.valor.id && !estaCobrada(saldo),
      )
      .map((propio) => ({ ...vigente, ...propio })),
  );
}

const enTexto = (importes: readonly Importe<Moneda>[]) =>
  sumaPorMoneda(importes).map(formatearImporte);

function deudaDe(
  hoy: FechaHora,
  pendientes: readonly FacturaPorCobrar[],
): Deuda {
  return {
    saldos: enTexto(pendientes.map(({ saldo }) => saldo.saldo)),
    vencidos: enTexto(
      pendientes
        .filter(({ factura }) => estaVencido(hoy, factura.valor.vencimiento))
        .map(({ saldo }) => saldo.saldo),
    ),
  };
}

function filaPorCobrar(
  hoy: FechaHora,
  { factura, servicioCodigo, cliente, saldo }: FacturaPorCobrar,
): FilaPorCobrar {
  return {
    facturaId: factura.valor.id,
    servicioId: factura.valor.servicioId,
    servicio: servicioCodigo,
    cliente,
    numero: factura.valor.numero,
    vencimiento: diaConBarras(factura.valor.vencimiento),
    total: formatearImporte(saldo.total),
    saldo: formatearImporte(saldo.saldo),
    atraso: atrasoDe(hoy, factura.valor.vencimiento),
    documentoId: factura.valor.documentoId,
  };
}

function lineaDeAvance(avance: AvanceEnMoneda): LineaDeAvance {
  return {
    moneda: avance.moneda,
    total: formatearImporte(avance.total),
    facturado: formatearImporte(avance.facturado),
    cobrado: formatearImporte(avance.cobrado),
    pendiente: formatearImporte(avance.pendiente),
  };
}

/** Lo que un comprobante aporta al avance: su total con IVA menos sus notas de crédito, y lo cobrado con sus retenciones. */
function paraAvance({ saldo }: FacturaConCobros) {
  return {
    total: facturadoNeto(saldo),
    cobrado: sumarEnMoneda(saldo.cobrado, saldo.retenido),
  };
}

export function crearCasosUsoCobros({
  transaccional,
  ...adjuntos
}: Dependencias): CasosUsoCobros {
  const { reloj, generadorId } = adjuntos;
  return {
    cobranza(servicioId) {
      return transaccional.ejecutar(async (repos) => {
        await servicioVigente(repos, servicioId);
        const facturas = await conCobrosDe(
          repos,
          await repos.facturas.listarDe(servicioId),
        );
        const cuentas = new Map<string, string>(
          (
            await repos
              .abm("Cuenta")
              .buscarPorIds(
                facturas.flatMap(({ cobros }) =>
                  cobros.map(({ valor }) => valor.cuentaId),
                ),
              )
          ).map(({ valor }) => [valor.id, valor.nombre]),
        );
        const quien = await nombresDeActores(repos);
        const retenciones = await repos.retenciones.listarDe(
          facturas.flatMap(({ cobros }) => cobros.map(({ valor }) => valor.id)),
        );
        const ordenDePago = await documentosListados(repos, [
          ...facturas.flatMap(({ cobros }) =>
            cobros.map(({ valor }) => valor.ordenPagoDocumentoId),
          ),
          ...retenciones.map(({ valor }) => valor.documentoId),
        ]);
        return facturas.map(({ factura, cobros, saldo }) => ({
          facturaId: factura.valor.id,
          total: formatearImporte(saldo.total),
          cobrado: formatearImporte(saldo.cobrado),
          retenido: formatearImporte(saldo.retenido),
          saldo: formatearImporte(saldo.saldo),
          cobrada: estaCobrada(saldo),
          cobros: cobros.map(({ valor, creadoPor }) => ({
            id: valor.id,
            fecha: diaConBarras(valor.fecha),
            dias: String(
              diferenciaEnDias(
                aFechaHora(valor.fecha),
                aFechaHora(factura.valor.fecha),
              ),
            ),
            importe: formatearImporte(valor.importe),
            retencion:
              valor.retencion === null ? "" : formatearImporte(valor.retencion),
            retenciones: retenciones
              .filter(({ valor: retencion }) => retencion.cobroId === valor.id)
              .map(({ valor: retencion }) => ({
                tipo: `${nombreDeTipoDeRetencion(retencion.tipo)}${
                  retencion.jurisdiccion === null
                    ? ""
                    : ` · ${nombreDeJurisdiccion(retencion.jurisdiccion)}`
                }`,
                importe: formatearImporte(
                  importeDeCentavos(retencion.importeCentavos, valor.importe),
                ),
                certificado: retencion.certificadoNumero ?? "",
                documento: ordenDePago(retencion.documentoId),
              })),
            retencionSinDetalle:
              valor.retencion !== null &&
              !retenciones.some(
                ({ valor: retencion }) => retencion.cobroId === valor.id,
              ),
            cuenta: cuentas.get(valor.cuentaId) ?? "",
            entrada: formatearImporte(valor.entrada),
            cambio:
              valor.cambioValor === null
                ? ""
                : `${formatearValorTipoDeCambio(valor.cambioValor)} · ${valor.cambioFuente ?? ""}`,
            ordenPagoNumero: valor.ordenPagoNumero ?? "",
            ordenPagoDocumento: ordenDePago(valor.ordenPagoDocumentoId),
            observaciones: valor.observaciones ?? "",
            quien: quien(creadoPor),
          })),
        }));
      });
    },

    avance(servicioId) {
      return transaccional.ejecutar(async (repos) => {
        await servicioVigente(repos, servicioId);
        const ordenes = await repos.ordenesCompra.listarDe(servicioId);
        const totales = new Map<string, Importe<Moneda>>();
        for (const orden of ordenes) {
          totales.set(orden.valor.id, await totalConAmpliaciones(repos, orden));
        }
        const facturas = await conCobrosDe(
          repos,
          await repos.facturas.listarDe(servicioId),
        );
        // Sin orden (servicio sin factura, R8), el total es la cotización vigente.
        const { total: sinOrden } = await cuentasDeAjustes(repos, servicioId);
        return {
          servicio: avancePorMoneda(
            ordenes.length === 0
              ? sinOrden === null
                ? []
                : [sinOrden]
              : ordenes.map(
                  ({ valor }) => totales.get(valor.id) ?? valor.importe,
                ),
            facturas.map(paraAvance),
          ).map(lineaDeAvance),
          ordenes: Object.fromEntries(
            ordenes.map(({ valor: orden }) => [
              orden.id,
              avancePorMoneda(
                [totales.get(orden.id) ?? orden.importe],
                facturas
                  .filter(
                    ({ factura }) => factura.valor.ordenCompraId === orden.id,
                  )
                  .map(paraAvance),
              ).map(lineaDeAvance),
            ]),
          ),
        };
      });
    },

    formulario(facturaId) {
      return transaccional.ejecutar(async (repos) => {
        const factura = await facturaVigente(repos, facturaId);
        const { saldo } = await conSuSaldo(repos, factura);
        return {
          servicioId: factura.valor.servicioId,
          numero: factura.valor.numero,
          saldo: formatearImporte(saldo.saldo),
          campos: camposDeCobro(factura.valor.importe.moneda),
          elegibles: { cuentaId: await cuentasActivas(repos) },
          escrito: { fecha: formatearISO(reloj.ahora()).slice(0, 10) },
        };
      });
    },

    deudaDeCliente(clienteId) {
      return transaccional.ejecutar(async (repos) => {
        const hoy = reloj.ahora();
        const pendientes = await facturasPorCobrar(repos, clienteId);
        return {
          ...deudaDe(hoy, pendientes),
          filas: pendientes.map((pendiente) => filaPorCobrar(hoy, pendiente)),
        };
      });
    },

    deudaPorCliente() {
      return transaccional.ejecutar(async (repos) => {
        const hoy = reloj.ahora();
        const porCliente = new Map<string, FacturaPorCobrar[]>();
        for (const pendiente of await facturasPorCobrar(repos)) {
          const { clienteId } = pendiente;
          porCliente.set(clienteId, [
            ...(porCliente.get(clienteId) ?? []),
            pendiente,
          ]);
        }
        return new Map(
          [...porCliente].map(([id, pendientes]) => [
            id,
            deudaDe(hoy, pendientes),
          ]),
        );
      });
    },

    totalesDeFacturas(servicioId) {
      return transaccional.ejecutar(async (repos) => {
        const facturas = await conCobrosDe(
          repos,
          await repos.facturas.listarDe(servicioId),
        );
        return {
          totales: enTexto(facturas.map(({ saldo }) => saldo.total)),
          saldos: enTexto(facturas.map(({ saldo }) => saldo.saldo)),
        };
      });
    },

    porCobrar(parametros) {
      const { orden, direccion } = parametrosDe(
        { orden: COLUMNAS_POR_COBRAR },
        parametros,
      );
      const elegido = z.uuid().catch("").parse(parametros.cliente);
      const soloVencidos = parametros.vencidos === "1";
      return transaccional.ejecutar(async (repos) => {
        const hoy = reloj.ahora();
        const todas = await facturasPorCobrar(repos);
        const clientes = [
          ...new Map(todas.map((p) => [p.clienteId, p.cliente])),
        ]
          .map(([valor, texto]) => ({ valor, texto }))
          .sort((a, b) => a.texto.localeCompare(b.texto, "es"));
        const pendientes = todas.filter(
          (p) =>
            (elegido === "" || p.clienteId === elegido) &&
            (!soloVencidos || estaVencido(hoy, p.factura.valor.vencimiento)),
        );
        return {
          orden,
          direccion,
          clientes,
          clienteId: elegido,
          soloVencidos,
          filas: ordenarPor(pendientes, CLAVE_DE_ORDEN[orden], direccion).map(
            (pendiente) => filaPorCobrar(hoy, pendiente),
          ),
          saldos: enTexto(pendientes.map(({ saldo }) => saldo.saldo)),
        };
      });
    },

    registrar(actor, facturaId, escrito, archivo = null, certificados = {}) {
      return transaccional.ejecutar(async (repos) => {
        await exigirRol(
          repos.usuarios,
          actor,
          ROLES_QUE_ESCRIBEN_SERVICIOS,
          catalogo.AUT_0009,
        );
        const factura = await facturaVigenteBloqueada(repos, facturaId);
        const { servicioId } = factura.valor;
        await exigirEtapa(repos, servicioId, "cobro");
        const errores: Record<string, string> = {};

        const dia = escrito.fecha ?? "";
        const errorDeDia = errorDeFecha(
          { tipo: "fecha", etiqueta: "Fecha" },
          dia,
        );
        if (errorDeDia !== undefined) {
          errores.fecha = errorDeDia;
        }
        const observaciones = (escrito.observaciones ?? "").trim();
        if (observaciones.length > MAXIMO_OBSERVACIONES) {
          errores.observaciones = `No puede pasar de ${MAXIMO_OBSERVACIONES} caracteres.`;
        }
        const ordenPagoNumero = (escrito.ordenPagoNumero ?? "").trim();
        if (ordenPagoNumero.length > MAXIMO_ORDEN_PAGO) {
          errores.ordenPagoNumero = `No puede pasar de ${MAXIMO_ORDEN_PAGO} caracteres.`;
        }
        const adjunto = validarAdjuntoOpcional(archivo);
        if (!adjunto.ok) {
          errores.archivo = adjunto.mensaje;
        }
        const cuentaId = escrito.cuentaId ?? "";
        if (esquemaId.safeParse(cuentaId).success) {
          await repos.cobros.bloquearCuenta(cuentaId);
        }
        const cuenta = await cuentaElegible(repos, cuentaId);
        if (cuenta === null) {
          errores.cuentaId = MENSAJE_CUENTA;
        }

        const cheque =
          cuenta?.valor.tipo === "cartera" ? leerCheque(escrito, dia) : null;
        if (cheque !== null) Object.assign(errores, cheque.errores);
        else if (cuenta !== null && traeDatosDeCheque(escrito)) {
          errores.cuentaId =
            "El cheque recibido va a una cuenta de cheques en cartera.";
        }

        const { moneda } = factura.valor.importe;
        const importeLeido = parsearImporte(escrito.importe ?? "", moneda);
        let importe: Importe<Moneda> | null = null;
        if (!importeLeido.ok) {
          errores.importe = MENSAJE_IMPORTE_ILEGIBLE;
        } else if (importeLeido.valor.centavos < 0n) {
          errores.importe = "El importe no puede ser negativo.";
        } else {
          importe = importeLeido.valor;
        }
        // Las retenciones por tipo y con certificado (B1). Con filas, `retencion` del cobro es su suma.
        const filasDeRetencion: {
          readonly indice: number;
          readonly tipo: string;
          readonly jurisdiccion: string | null;
          readonly importe: Importe<Moneda>;
          readonly certificado: string | null;
          readonly archivo: ReturnType<typeof validarAdjuntoOpcional>;
        }[] = [];
        const leidas = filasEscritas(
          escrito,
          PREFIJO_DE_RETENCION,
          MAXIMO_DE_RETENCIONES,
        );
        if (leidas.sobran) {
          errores._ = MENSAJE_DEMASIADAS_RETENCIONES;
        }
        for (const { indice, campos } of leidas.filas) {
          const en = (campo: string) =>
            nombreDeFila(PREFIJO_DE_RETENCION, indice, campo);
          const tipo = (campos.tipo ?? "").trim();
          const jurisdiccion = (campos.jurisdiccion ?? "").trim();
          const certificado = (campos.certificado ?? "").trim();
          const importeDeFila = parsearImporte(campos.importe ?? "", moneda);
          const archivoDeFila = validarAdjuntoOpcional(
            certificados[indice] ?? null,
          );
          if (!esTipoDeRetencion(tipo)) {
            errores[en("tipo")] = "Elegí el tipo de retención.";
          } else if (llevaJurisdiccion(tipo) && !esJurisdiccion(jurisdiccion)) {
            errores[en("jurisdiccion")] = "Elegí la jurisdicción.";
          }
          if (!importeDeFila.ok) {
            errores[en("importe")] = MENSAJE_RETENCION_ILEGIBLE;
          } else if (importeDeFila.valor.centavos <= 0n) {
            errores[en("importe")] = "Tiene que ser mayor que cero.";
          }
          if (certificado.length > MAXIMO_ORDEN_PAGO) {
            errores[en("certificado")] =
              `No puede pasar de ${MAXIMO_ORDEN_PAGO} caracteres.`;
          }
          if (!archivoDeFila.ok) {
            errores[en("archivo")] = archivoDeFila.mensaje;
          }
          if (esTipoDeRetencion(tipo) && importeDeFila.ok) {
            filasDeRetencion.push({
              indice,
              tipo,
              jurisdiccion: llevaJurisdiccion(tipo) ? jurisdiccion : null,
              importe: importeDeFila.valor,
              certificado: certificado === "" ? null : certificado,
              archivo: archivoDeFila,
            });
          }
        }

        // Sin filas, el campo único de antes (retención «sin detalle»): lo siguen usando los casos de uso que ya lo mandan.
        const retencionEscrita = (escrito.retencion ?? "").trim();
        const retencionLeida =
          filasDeRetencion.length > 0 || retencionEscrita === ""
            ? null
            : parsearImporte(retencionEscrita, moneda);
        let retencion: Importe<Moneda> | null = sumaDeRetenciones(
          moneda,
          filasDeRetencion,
        );
        if (retencionLeida?.ok === false) {
          errores.retencion = MENSAJE_RETENCION_ILEGIBLE;
        } else if (retencionLeida?.ok === true) {
          if (retencionLeida.valor.centavos < 0n) {
            errores.retencion = "La retención no puede ser negativa.";
          } else if (retencionLeida.valor.centavos > 0n) {
            retencion = retencionLeida.valor;
          }
        }
        const hayErrorDeFila = Object.keys(errores).some((campo) =>
          campo.startsWith(`${PREFIJO_DE_RETENCION}.`),
        );

        let aceptado: Importe<Moneda> | null = null;
        if (
          importe !== null &&
          errores.retencion === undefined &&
          !hayErrorDeFila
        ) {
          const actual = await conSuSaldo(repos, factura);
          const nuevo = pagar(
            {
              total: actual.saldo.total,
              pagado: actual.saldo.cobrado,
              saldo: actual.saldo.saldo,
            },
            retencion === null ? importe : sumarEnMoneda(importe, retencion),
          );
          if (nuevo.ok) {
            aceptado = importe;
          } else {
            errores.importe = mensajeDeSaldo(
              nuevo.error.motivo,
              actual.saldo,
              TEXTOS,
            );
          }
        }

        const {
          cambio,
          enCuenta,
          errores: deCambio,
        } = movimientoEnCuenta({
          escrito,
          actor,
          dia,
          diaValido: errores.fecha === undefined,
          importe: aceptado,
          monedaDeLaCuenta:
            cuenta === null ? null : monedaDe(cuenta.valor.moneda),
          textos: TEXTOS,
        });
        Object.assign(errores, deCambio);
        if (cheque !== null && enCuenta?.centavos === 0n) {
          errores.importe = "El cheque tiene que tener un importe positivo.";
        }

        if (
          aceptado === null ||
          enCuenta === null ||
          cuenta === null ||
          !adjunto.ok ||
          Object.keys(errores).length > 0
        ) {
          return { ok: false, errores };
        }
        const ordenPagoDocumentoId = await guardarAdjuntoOpcional(
          actor,
          repos,
          adjuntos,
          adjunto.archivo,
        );
        const cobroId = identificadorDesde<string>(generadorId.generar());
        await repos.cobros.crear(
          actor,
          crearAuditable(
            {
              id: cobroId,
              facturaId,
              fecha: dia,
              importe: aceptado,
              retencion,
              cuentaId: cuenta.valor.id,
              entrada: enCuenta,
              cambioValor: cambio?.valor ?? null,
              cambioFuente: cambio === null ? null : cambio.fuente.trim(),
              ordenPagoNumero: ordenPagoNumero === "" ? null : ordenPagoNumero,
              ordenPagoDocumentoId,
              observaciones: observaciones === "" ? null : observaciones,
            },
            actor,
            reloj,
          ),
        );
        if (cheque?.datos != null) {
          await repos.cheques.crear(actor, {
            ...cheque.datos,
            direccion: "recibido",
            cobroId,
            importeCentavos: enCuenta.centavos,
            moneda: enCuenta.moneda,
          });
        }
        for (const fila of filasDeRetencion) {
          await repos.retenciones.crear(
            actor,
            crearAuditable(
              {
                id: identificadorDesde<string>(generadorId.generar()),
                cobroId,
                tipo: fila.tipo,
                jurisdiccion: fila.jurisdiccion,
                importeCentavos: fila.importe.centavos,
                certificadoNumero: fila.certificado,
                fecha: dia,
                documentoId: await guardarAdjuntoOpcional(
                  actor,
                  repos,
                  adjuntos,
                  fila.archivo.ok ? fila.archivo.archivo : null,
                ),
              },
              actor,
              reloj,
            ),
          );
        }
        await cerrarSiEstaCobrado(actor, repos, reloj, servicioId);
        return { ok: true };
      });
    },

    marcarAnulado(actor, cobroId, rechazoDeCheque) {
      return transaccional.ejecutar(async (repos) => {
        await exigirRol(
          repos.usuarios,
          actor,
          ROLES_QUE_ESCRIBEN_SERVICIOS,
          catalogo.AUT_0009,
        );
        const noExiste = () =>
          nuevoError(catalogo.DOM_0009, { entidad: "Cobro", id: cobroId });
        const inicial = esquemaId.safeParse(cobroId).success
          ? await repos.cobros.buscarPorId(cobroId)
          : null;
        if (inicial === null || inicial.eliminadoEn !== undefined)
          throw noExiste();
        const { servicioId } = (
          await facturaVigenteBloqueada(repos, inicial.valor.facturaId)
        ).valor;
        const registro = await repos.cobros.buscarPorId(cobroId);
        if (registro === null) throw noExiste();
        const anulado = marcarEliminado(registro, actor, reloj);
        if (!anulado.ok) throw noExiste();
        if (rechazoDeCheque === undefined) {
          await exigirEtapa(repos, servicioId, "cobro");
        }
        if (!(await repos.cheques.bajaPorCobro(actor, cobroId))) {
          throw nuevoError(catalogo.DOM_0051, {});
        }
        await repos.cobros.actualizar(
          actor,
          anulado.valor,
          "eliminar",
          rechazoDeCheque,
        );
        await bajaDeAdjuntoOpcional(
          actor,
          repos,
          reloj,
          registro.valor.ordenPagoDocumentoId,
        );
        if (rechazoDeCheque !== undefined) {
          await cambiarPorCausa(
            actor,
            repos,
            reloj,
            servicioId,
            "rechazoDeCheque",
            rechazoDeCheque,
          );
        }
        // Las retenciones del cobro anulado se dan de baja con sus certificados.
        for (const retencion of await repos.retenciones.listarDe([cobroId])) {
          const baja = marcarEliminado(retencion, actor, reloj);
          if (baja.ok) {
            await repos.retenciones.actualizar(actor, baja.valor, "eliminar");
            await bajaDeAdjuntoOpcional(
              actor,
              repos,
              reloj,
              retencion.valor.documentoId,
            );
          }
        }
      });
    },
  };
}
