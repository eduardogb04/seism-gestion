/**
 * Los pagos de egresos (F2-09, ADR 0034). Un pago no es un ABM: su validación
 * depende del saldo en la base, así que tiene su propio caso de uso.
 *
 * - El importe de un pago es **lo que cancela de la deuda**, en la moneda del
 *   egreso. Si la cuenta es de otra moneda, el tipo de cambio se carga a mano y
 *   lo que salió de la cuenta lo calcula el dominio (`importeEnCuenta`).
 * - `registrarPago` toma las filas del egreso y de la cuenta antes de leer el
 *   saldo, así dos pagos a la vez no pasan del total; corre entero en una
 *   transacción y la auditoría la deja el repositorio en esa misma.
 * - Lo que la persona puede corregir vuelve por campo, no se lanza. `DOM-0009`
 *   si el egreso o el pago no existen o están dados de baja.
 * - Anular un pago es una baja lógica: el saldo vuelve y queda en la auditoría.
 * - Lo que se muestra sale ya escrito (importes, fechas): `app` no importa el
 *   dominio salvo por tipos.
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
import { numeroFiscalConGuion } from "../../dominio/compartido/fiscal.ts";
import { identificadorDesde } from "../../dominio/compartido/identificador.ts";
import {
  formatearImporte,
  formatearValorTipoDeCambio,
  type Importe,
  type Moneda,
  parsearImporte,
} from "../../dominio/compartido/importe.ts";
import { formatearISO, type Reloj } from "../../dominio/compartido/reloj.ts";
import { pagar, saldoDe } from "../../dominio/compartido/saldo.ts";
import { nombreDeTipoDeComprobanteEgreso } from "../../dominio/egresos/desglose.ts";
import { esFacturaDelExterior } from "../../dominio/egresos/exterior.ts";
import type { GeneradorId } from "../../puertos/generador-id.ts";
import type { RegistroAbm } from "../../puertos/repositorios/abm.ts";
import { COLUMNAS_POR_PAGAR } from "../../puertos/repositorios/pagos.ts";
import type {
  RepositoriosEnTransaccion,
  Transaccional,
} from "../../puertos/repositorios/transaccion.ts";
import {
  type ErroresPorCampo,
  type OpcionDeRelacion,
  parametrosDe,
} from "../abm/abm.ts";
import { cambioVisible } from "../abm/cambio.ts";
import {
  type CampoAbm,
  type Escrito,
  errorDeFecha,
  textoDeServicio,
} from "../abm/definicion.ts";
import { EGRESOS } from "../abm/egresos.ts";
import {
  atrasoDe,
  camposDeMovimiento,
  cuentaElegible,
  cuentasActivas,
  MENSAJE_CUENTA,
  MENSAJE_IMPORTE_ILEGIBLE,
  mensajeDeSaldo,
  monedaDe,
  movimientoEnCuenta,
  type TextosDeSaldo,
  TODAS,
} from "../compartido/movimientos.ts";
import { tamanoLegible } from "../documentos/documentos.ts";
import { exigirRol } from "../usuarios/reglas.ts";

const PAGOS_POR_PAGINA = 25;
const MAXIMO_OBSERVACIONES = 1000;

const esquemaId = z.uuid();

function comprobanteVisible({
  tipoComprobante,
  numeroComprobante,
  puntoVenta,
  numeroComprobanteFiscal,
}: RegistroAbm<"Egreso">["valor"]): string {
  const exterior = esFacturaDelExterior(tipoComprobante);
  const tipo =
    tipoComprobante === null
      ? ""
      : nombreDeTipoDeComprobanteEgreso(tipoComprobante);
  const numero =
    !exterior && puntoVenta !== null && numeroComprobanteFiscal !== null
      ? numeroFiscalConGuion(puntoVenta, numeroComprobanteFiscal)
      : numeroComprobante?.trim() || String(numeroComprobanteFiscal ?? "");
  return [tipo, numero].filter(Boolean).join(exterior ? " · " : " ") || "—";
}

type DependenciasPagos = {
  readonly transaccional: Transaccional;
  readonly reloj: Reloj;
  readonly generadorId: GeneradorId;
};

type ResultadoPago =
  | { readonly ok: true }
  | { readonly ok: false; readonly errores: ErroresPorCampo };

/** Un pago de la lista de un egreso, listo para mostrarse. */
type PagoVisible = {
  readonly id: string;
  /** dd/mm/aaaa */
  readonly fecha: string;
  readonly importe: string;
  readonly cuenta: string;
  /** Lo que salió de la cuenta, en su moneda. */
  readonly salida: string;
  /** `1.184,25 · BNA vendedor`; vacío si no hubo tipo de cambio. */
  readonly cambio: string;
  readonly observaciones: string;
  /** El email de quien lo cargó, o el nombre del proceso. */
  readonly quien: string;
};

export type DetalleEgreso = {
  readonly concepto: string;
  readonly moneda: Moneda;
  /** Los datos del egreso, de solo lectura: se editan desde su listado. */
  readonly datos: readonly {
    readonly etiqueta: string;
    readonly valor: string;
  }[];
  /** El comprobante adjunto, si tiene: lo que hace falta para ofrecer su descarga. */
  readonly comprobante: {
    readonly id: string;
    readonly nombre: string;
    readonly tamano: string;
  } | null;
  readonly total: string;
  readonly pagado: string;
  readonly saldo: string;
  /** El saldo es cero. */
  readonly saldado: boolean;
  readonly pagos: readonly PagoVisible[];
  /** Las cuentas activas, para elegir de dónde sale un pago. */
  readonly cuentas: readonly OpcionDeRelacion[];
  /** Los campos del formulario de alta de un pago, con el importe en la moneda del egreso. */
  readonly campos: readonly (readonly [string, CampoAbm])[];
};

/** Una fila de *Por pagar*, con todo escrito para mostrarse. */
type FilaPorPagarVista = {
  readonly id: string;
  readonly fecha: string;
  readonly concepto: string;
  readonly centroCosto: string;
  readonly proveedor: string;
  readonly total: string;
  readonly pagado: string;
  readonly saldo: string;
  /** Todavía debe algo: se le ofrece pagar. */
  readonly conSaldo: boolean;
  readonly vencimiento: string;
  /** `10 días`, o vacío si no está vencido. */
  readonly atraso: string;
};

type ListadoPorPagar = {
  readonly orden: (typeof COLUMNAS_POR_PAGAR)[number];
  readonly direccion: "asc" | "desc";
  readonly filas: readonly FilaPorPagarVista[];
  /** Cuántos egresos hay en todas las páginas. */
  readonly total: number;
  readonly pagina: number;
  readonly paginas: number;
  readonly incluirPagados: boolean;
  /** El proveedor elegido (su id) o vacío: todos. */
  readonly proveedorId: string;
  readonly soloVencidos: boolean;
  /** Los proveedores con algo pendiente, para el filtro. */
  readonly proveedores: readonly {
    readonly valor: string;
    readonly texto: string;
  }[];
  /** Lo que queda por pagar, un total por moneda. */
  readonly saldos: readonly string[];
};

export type CasosUsoPagos = {
  /** El egreso con su saldo, sus pagos y lo que hace falta para cargar uno nuevo. `DOM-0009` si no existe. */
  detalle(egresoId: string): Promise<DetalleEgreso>;
  /** Los egresos con saldo, por vencimiento o por la columna que se pida. */
  porPagar(
    parametros: Readonly<Record<string, unknown>>,
  ): Promise<ListadoPorPagar>;
  /** Los ids de los egresos que todavía deben algo: a los que se les ofrece pagar. */
  pendientes(): Promise<readonly string[]>;
  registrarPago(
    actor: Actor,
    egresoId: string,
    escrito: Escrito,
  ): Promise<ResultadoPago>;
  marcarPagoAnulado(actor: Actor, pagoId: string): Promise<void>;
};

function diaConBarras(dia: string): string {
  const [anio, mes, numero] = dia.split("-");
  return `${numero}/${mes}/${anio}`;
}

async function egresoVigente(
  repos: RepositoriosEnTransaccion,
  id: string,
): Promise<RegistroAbm<"Egreso">> {
  const registro = esquemaId.safeParse(id).success
    ? await repos.abm("Egreso").buscarPorId(id)
    : null;
  if (registro === null || registro.eliminadoEn !== undefined) {
    throw nuevoError(catalogo.DOM_0009, { entidad: "Egreso", id });
  }
  return registro;
}

/** El saldo de un egreso con sus pagos vigentes, del más viejo al más nuevo. */
async function saldoDelEgreso(
  repos: RepositoriosEnTransaccion,
  egreso: RegistroAbm<"Egreso">,
) {
  const { registros } = await repos.pagos.listar({
    buscaEn: [],
    filtros: [{ columna: "egresoId", igual: egreso.valor.id }],
    marcadas: [],
    periodo: null,
    orden: "fecha",
    direccion: "asc",
    saltear: 0,
    cantidad: TODAS,
  });
  const saldo = saldoDe(
    egreso.valor.importe,
    registros.map(({ valor }) => valor.importe),
  );
  if (!saldo.ok) {
    throw nuevoError(catalogo.INF_0001, {
      motivo: "los pagos guardados de un egreso no cierran con su total",
      egresoId: egreso.valor.id,
    });
  }
  return { saldo: saldo.valor, registros };
}

const TEXTOS: TextosDeSaldo = {
  verbo: "pagar",
  deuda: "el egreso",
  deLaDeuda: "del egreso",
};

export function crearCasosUsoPagos({
  transaccional,
  reloj,
  generadorId,
}: DependenciasPagos): CasosUsoPagos {
  return {
    detalle(egresoId) {
      return transaccional.ejecutar(async (repos) => {
        const egreso = await egresoVigente(repos, egresoId);
        const { saldo, registros } = await saldoDelEgreso(repos, egreso);
        const datos = egreso.valor;
        const cuentas = await repos
          .abm("Cuenta")
          .buscarPorIds(registros.map(({ valor }) => valor.cuentaId));
        const nombresDeCuenta = new Map<string, string>(
          cuentas.map(({ valor }) => [valor.id, valor.nombre]),
        );
        const emails = new Map(
          (await repos.usuarios.listar()).map(({ valor }) => [
            valor.id,
            valor.email,
          ]),
        );
        const centro = await repos
          .abm("CentroCosto")
          .buscarPorId(datos.centroCostoId);
        const proveedor =
          datos.proveedorId === null
            ? null
            : await repos.abm("Proveedor").buscarPorId(datos.proveedorId);
        const servicio =
          datos.servicioId === null
            ? null
            : await repos.servicios.buscarPorId(datos.servicioId);
        const comprobante =
          datos.comprobanteId === null
            ? null
            : await repos.documentos.buscarPorId(datos.comprobanteId);
        return {
          concepto: datos.concepto,
          datos: [
            { etiqueta: "Fecha", valor: diaConBarras(datos.fecha) },
            { etiqueta: "Centro de costo", valor: centro?.valor.nombre ?? "" },
            {
              etiqueta: "Servicio",
              valor:
                servicio === null
                  ? ""
                  : textoDeServicio(
                      servicio.valor.codigo,
                      servicio.valor.titulo,
                    ),
            },
            {
              etiqueta: "Proveedor",
              valor: proveedor?.valor.razonSocial ?? "",
            },
            { etiqueta: "Comprobante", valor: comprobanteVisible(datos) },
            {
              etiqueta: "Tipo de cambio",
              valor:
                cambioVisible(datos.cambio, datos.importe.moneda)?.texto ?? "",
            },
            {
              etiqueta: "Vencimiento",
              valor:
                datos.vencimiento === null
                  ? ""
                  : diaConBarras(datos.vencimiento),
            },
            { etiqueta: "Observaciones", valor: datos.observaciones ?? "" },
          ],
          comprobante:
            comprobante === null || comprobante.eliminadoEn !== undefined
              ? null
              : {
                  id: comprobante.valor.id,
                  nombre: comprobante.valor.nombre,
                  tamano: tamanoLegible(comprobante.valor.tamano),
                },
          total: formatearImporte(saldo.total),
          pagado: formatearImporte(saldo.pagado),
          saldo: formatearImporte(saldo.saldo),
          saldado: saldo.saldo.centavos === 0n,
          moneda: datos.importe.moneda,
          pagos: registros.map(({ valor, creadoPor }) => ({
            id: valor.id,
            fecha: diaConBarras(valor.fecha),
            importe: formatearImporte(valor.importe),
            cuenta: nombresDeCuenta.get(valor.cuentaId) ?? "",
            salida: formatearImporte(valor.salida),
            cambio:
              valor.cambioValor === null
                ? ""
                : `${formatearValorTipoDeCambio(valor.cambioValor)} · ${valor.cambioFuente ?? ""}`,
            observaciones: valor.observaciones ?? "",
            quien:
              creadoPor.tipo === "sistema"
                ? creadoPor.proceso
                : (emails.get(creadoPor.usuarioId) ?? creadoPor.usuarioId),
          })),
          cuentas: await cuentasActivas(repos),
          campos: camposDeMovimiento(datos.importe.moneda),
        };
      });
    },

    porPagar(parametros) {
      const leidos = z
        .object({
          pagados: z.string().catch(""),
          pagina: z.coerce.number().int().min(1).catch(1),
          proveedor: z.uuid().catch(""),
          vencidos: z.string().catch(""),
        })
        .parse(parametros);
      const { orden, direccion } = parametrosDe(
        { orden: COLUMNAS_POR_PAGAR },
        parametros,
      );
      const incluirPagados = leidos.pagados === "si";
      const soloVencidos = leidos.vencidos === "1";
      return transaccional.ejecutar(async (repos) => {
        const hoy = reloj.ahora();
        const { filas, total, saldos, proveedores } =
          await repos.pagos.porPagar({
            incluirPagados,
            orden,
            direccion,
            ...(leidos.proveedor === ""
              ? {}
              : { proveedorId: leidos.proveedor }),
            ...(soloVencidos
              ? { vencidosAntesDe: formatearISO(hoy).slice(0, 10) }
              : {}),
            saltear: (leidos.pagina - 1) * PAGOS_POR_PAGINA,
            cantidad: PAGOS_POR_PAGINA,
          });
        return {
          orden,
          direccion,
          filas: filas.map((fila) => {
            return {
              id: fila.id,
              fecha: diaConBarras(fila.fecha),
              concepto: fila.concepto,
              centroCosto: fila.centroCosto,
              proveedor: fila.proveedor ?? "",
              total: formatearImporte(fila.total),
              pagado: formatearImporte(fila.pagado),
              saldo: formatearImporte(fila.saldo),
              conSaldo: fila.saldo.centavos > 0n,
              vencimiento:
                fila.vencimiento === null ? "" : diaConBarras(fila.vencimiento),
              atraso:
                fila.vencimiento !== null && fila.saldo.centavos > 0n
                  ? atrasoDe(hoy, fila.vencimiento)
                  : "",
            };
          }),
          total,
          pagina: leidos.pagina,
          paginas: Math.max(1, Math.ceil(total / PAGOS_POR_PAGINA)),
          incluirPagados,
          proveedorId: leidos.proveedor,
          soloVencidos,
          proveedores: proveedores.map(({ id, nombre }) => ({
            valor: id,
            texto: nombre,
          })),
          saldos: saldos.map(formatearImporte),
        };
      });
    },

    pendientes() {
      return transaccional.ejecutar(async (repos) => {
        const { filas } = await repos.pagos.porPagar({
          incluirPagados: false,
          saltear: 0,
          cantidad: TODAS,
        });
        return filas.map(({ id }) => id);
      });
    },

    registrarPago(actor, egresoId, escrito) {
      return transaccional.ejecutar(async (repos) => {
        await exigirRol(
          repos.usuarios,
          actor,
          EGRESOS.rolesQueEscriben,
          catalogo.AUT_0009,
        );
        if (!esquemaId.safeParse(egresoId).success) {
          throw nuevoError(catalogo.DOM_0009, {
            entidad: "Egreso",
            id: egresoId,
          });
        }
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

        // Las filas del egreso y de la cuenta se toman antes de leer el saldo.
        const cuentaId = escrito.cuentaId ?? "";
        if (esquemaId.safeParse(cuentaId).success) {
          await repos.pagos.bloquearParaPagar(egresoId, cuentaId);
        }
        const egreso = await egresoVigente(repos, egresoId);
        const cuenta = await cuentaElegible(repos, cuentaId);
        if (cuenta === null) {
          errores.cuentaId = MENSAJE_CUENTA;
        }

        const chequeId = escrito.chequeId ?? "";
        const endoso =
          cuenta?.valor.tipo === "cartera" &&
          esquemaId.safeParse(chequeId).success
            ? await repos.cheques.paraEndosar(chequeId, cuentaId)
            : null;
        const emitido =
          cuenta?.valor.tipo === "banco" &&
          traeDatosDeCheque(escrito) &&
          chequeId === ""
            ? leerCheque(escrito, dia, cuenta.valor.nombre)
            : null;
        const { moneda } = egreso.valor.importe;
        if (cuenta?.valor.tipo === "cartera") {
          if (endoso === null || endoso.moneda !== moneda) {
            errores.chequeId =
              "Elegí un cheque en cartera de la misma moneda que el egreso.";
          }
        } else if (emitido !== null) {
          Object.assign(errores, emitido.errores);
        } else if (cuenta !== null && traeDatosDeCheque(escrito)) {
          errores.cuentaId =
            "Elegí una cuenta bancaria para emitir un cheque o una cartera para endosarlo.";
        }
        const leido = parsearImporte(escrito.importe ?? "", moneda);
        let importe: Importe<Moneda> | null = null;
        if (!leido.ok) {
          errores.importe = MENSAJE_IMPORTE_ILEGIBLE;
        } else {
          const { saldo } = await saldoDelEgreso(repos, egreso);
          const nuevo = pagar(saldo, leido.valor);
          if (nuevo.ok) {
            importe = leido.valor;
          } else {
            errores.importe = mensajeDeSaldo(nuevo.error.motivo, saldo, TEXTOS);
          }
        }

        const {
          cambio,
          enCuenta: salida,
          errores: deCambio,
        } = movimientoEnCuenta({
          escrito,
          actor,
          dia,
          diaValido: errores.fecha === undefined,
          importe,
          monedaDeLaCuenta:
            cuenta === null ? null : monedaDe(cuenta.valor.moneda),
          textos: TEXTOS,
        });
        Object.assign(errores, deCambio);
        if (
          endoso !== null &&
          salida !== null &&
          (salida.moneda !== endoso.moneda ||
            salida.centavos !== endoso.importeCentavos)
        ) {
          errores.chequeId =
            "El pago tiene que ser por el importe completo del cheque.";
        }
        if (
          importe === null ||
          salida === null ||
          cuenta === null ||
          Object.keys(errores).length > 0
        ) {
          return { ok: false, errores };
        }
        const pagoId = identificadorDesde<string>(generadorId.generar());
        await repos.pagos.crear(
          actor,
          crearAuditable(
            {
              id: pagoId,
              egresoId,
              fecha: dia,
              importe,
              cuentaId: cuenta.valor.id,
              salida,
              cambioValor: cambio?.valor ?? null,
              cambioFuente: cambio === null ? null : cambio.fuente.trim(),
              observaciones: observaciones === "" ? null : observaciones,
            },
            actor,
            reloj,
          ),
        );
        if (endoso !== null)
          await repos.cheques.endosar(actor, chequeId, pagoId);
        if (emitido?.datos != null) {
          await repos.cheques.crear(actor, {
            ...emitido.datos,
            direccion: "emitido",
            pagoId,
            importeCentavos: salida.centavos,
            moneda: salida.moneda,
          });
        }
        return { ok: true };
      });
    },

    marcarPagoAnulado(actor, pagoId) {
      return transaccional.ejecutar(async (repos) => {
        await exigirRol(
          repos.usuarios,
          actor,
          EGRESOS.rolesQueEscriben,
          catalogo.AUT_0009,
        );
        const registro = esquemaId.safeParse(pagoId).success
          ? await repos.pagos.buscarPorId(pagoId)
          : null;
        if (registro === null || registro.eliminadoEn !== undefined) {
          throw nuevoError(catalogo.DOM_0009, { entidad: "Pago", id: pagoId });
        }
        const anulado = marcarEliminado(registro, actor, reloj);
        if (!anulado.ok) {
          throw nuevoError(catalogo.DOM_0009, { entidad: "Pago", id: pagoId });
        }
        await repos.pagos.actualizar(actor, anulado.valor, "eliminar");
      });
    },
  };
}
