/**
 * Operaciones de Egresos: los pagos de cada egreso, su detalle fiscal y las
 * lecturas de sus pantallas (listado, por pagar, pagado). El alta, la edición
 * y la baja del egreso salen del molde ABM (`egresos.crear`, ... en catalogo.ts).
 * Las reglas las siguen decidiendo los casos de uso.
 */

import { z } from "zod";
import { cabecerasDe, MARCADA } from "../../casos-uso/abm/definicion.ts";
import {
  EGRESOS,
  sinArchivoDelComprobante,
} from "../../casos-uso/abm/egresos.ts";
import { PREFIJO_DE_LINEA } from "../../casos-uso/egresos/desglose-de-egreso.ts";
import {
  CONCEPTOS_DE_DESGLOSE,
  type ConceptoDeDesglose,
} from "../../dominio/egresos/desglose.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import { guardarDatosDelExterior } from "../egresos-exterior.ts";
import { generarPendientes } from "../gastos-recurrentes.ts";
import {
  aceptado,
  jsonPlano,
  PARAMETROS_DE_PERIODO,
  sinAusentes,
} from "./ayudas.ts";
import { LARGO_DE_FUENTE } from "./campos.ts";
import { definirOperacion, type Operacion } from "./operacion.ts";

const ID = z.string().max(64);
const NUMERO = z.union([z.number(), z.string().max(30)]);
const CONCEPTOS = CONCEPTOS_DE_DESGLOSE.map(({ valor }) => valor) as [
  ConceptoDeDesglose,
  ...ConceptoDeDesglose[],
];

/** Una línea del desglose fiscal; `concepto` opcional para la fila vacía que conserva el lugar. */
export const LINEA = z
  .object({
    // El formulario manda "" en una fila sin concepto: el caso de uso lo pide por campo.
    concepto: z.preprocess(
      (valor) => (valor === "" ? undefined : valor),
      z.enum(CONCEPTOS).optional(),
    ),
    jurisdiccion: z.string().max(60).optional(),
    importe: NUMERO.optional(),
  })
  .strict();

/** Las líneas como las escribe el formulario: `linea.<n>.<campo>`, en su orden. */
export function escritoDeLineas(
  lineas: readonly z.infer<typeof LINEA>[] | undefined,
): Record<string, string> {
  const escrito: Record<string, string> = {};
  (lineas ?? []).forEach((linea, indice) => {
    for (const [campo, valor] of Object.entries(linea)) {
      if (valor !== undefined) {
        escrito[`${PREFIJO_DE_LINEA}.${indice}.${campo}`] = String(valor);
      }
    }
  });
  return escrito;
}

export const registrarPagoDeEgreso = definirOperacion({
  nombre: "egresos.registrar_pago",
  descripcion:
    "Registra un pago de un egreso: fecha (aaaa-mm-dd), importe en la moneda del egreso, id de la cuenta desde la que se paga y observaciones opcionales. Si la cuenta es de otra moneda, tipoDeCambio (pesos por dólar) y fuenteDelCambio. No puede superar el saldo. Para emitir desde un banco, usá chequeFormato (fisico o echeq), chequeNumero y chequeFechaPago. Para endosar desde una cartera, indicá chequeId y el importe completo en la misma moneda del egreso. Devuelve ok.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      egresoId: ID,
      fecha: z.string().max(10).optional(),
      importe: NUMERO.optional(),
      cuentaId: ID.optional(),
      tipoDeCambio: z.string().max(40).optional(),
      fuenteDelCambio: z.string().max(LARGO_DE_FUENTE).optional(),
      chequeId: ID.optional(),
      chequeFormato: z.enum(["fisico", "echeq"]).optional(),
      chequeNumero: z.string().max(40).optional(),
      chequeFechaPago: z.string().max(10).optional(),
      observaciones: z.string().max(5000).optional(),
    })
    .strict(),
  async ejecutar({ actor }, { egresoId, ...campos }) {
    aceptado(
      await armado().pagos.registrarPago(
        actor,
        egresoId,
        Object.fromEntries(
          Object.entries(campos)
            .filter(([, valor]) => valor !== undefined)
            .map(([clave, valor]) => [clave, String(valor)]),
        ),
      ),
    );
    return { ok: true as const };
  },
});

export const anularPagoDeEgreso = definirOperacion({
  nombre: "egresos.anular_pago",
  descripcion:
    "Anula un pago de un egreso por el id del pago: el saldo del egreso vuelve a subir. Pedir confirmación antes.",
  tipo: "destructiva",
  usaIa: false,
  entrada: z.object({ pagoId: ID }).strict(),
  async ejecutar({ actor }, { pagoId }) {
    await armado().pagos.marcarPagoAnulado(actor, pagoId);
    return { ok: true as const };
  },
});

export const guardarDetalleFiscal = definirOperacion({
  nombre: "egresos.guardar_detalle_fiscal",
  descripcion:
    "Guarda el detalle fiscal de un egreso: tipo de comprobante, punto de venta, número, período fiscal (aaaa-mm) y el desglose en líneas (concepto, jurisdicción si corresponde e importe). Reemplaza el desglose anterior. Reglas: una línea neto_* y su iva_* por cada alícuota de la factura (21, 10,5, 27, 5 o 2,5 %); lo que no integra el neto gravado va en no_gravado (en combustibles, el ICL y el IDC); exento en exento; cada percepción de IIBB en su línea con su jurisdicción; la suma de las líneas es exactamente el total del egreso y el IVA de cada alícuota tiene que coincidir con su neto. Facturas B, C y tickets: una sola línea no_gravado por el total (o el atajo sin_credito). Ejemplo, factura A de combustible: neto_21 100.000; iva_21 21.000; no_gravado 18.500 (ICL + IDC); percepcion_iibb 3.000 (Catamarca); total 142.500. Con el archivo del comprobante: si el egreso no tenía, se adjunta; si ya tenía, no se reemplaza y vuelve en avisos.",
  tipo: "escritura",
  usaIa: false,
  adjunto: "opcional",
  entrada: z
    .object({
      egresoId: ID,
      tipoComprobante: z.string().max(40).optional(),
      puntoVenta: NUMERO.optional(),
      numeroComprobanteFiscal: NUMERO.optional(),
      periodoFiscal: z.string().max(7).optional(),
      /** En el orden del formulario; una fila vacía conserva el lugar de las que siguen. */
      lineas: z.array(LINEA).max(100).optional(),
    })
    .strict(),
  async ejecutar({ actor }, { egresoId, lineas, ...campos }, archivo) {
    const escrito: Record<string, string> = escritoDeLineas(lineas);
    for (const [clave, valor] of Object.entries(campos)) {
      if (valor !== undefined) {
        escrito[clave] = String(valor);
      }
    }
    const { avisos } = aceptado(
      await armado().detalleFiscal.guardar(actor, egresoId, escrito, archivo),
    );
    return avisos.length === 0
      ? { ok: true as const }
      : { ok: true as const, avisos };
  },
});

export const guardarDatosDelExteriorDeEgreso = definirOperacion({
  nombre: "egresos.guardar_datos_del_exterior",
  descripcion:
    "Guarda los datos de una factura del exterior (egreso de tipo factura_exterior): país del prestador (clave de la lista de ARCA u otro), CUIT país, NIF y el IVA de la importación en pesos: forma (vep o percibido), fecha de ingreso (aaaa-mm-dd), importe, CUIT de la entidad de pago, número de VEP o liquidación y crédito computable (por defecto, el importe). Sin forma de IVA, no hay crédito fiscal. Reemplaza lo anterior.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      egresoId: ID,
      pais: z.string().max(40).optional(),
      cuitPais: z.string().max(20).optional(),
      nif: z.string().max(40).optional(),
      ivaForma: z.string().max(20).optional(),
      ivaFecha: z.string().max(10).optional(),
      ivaImporte: NUMERO.optional(),
      ivaCuitEntidad: z.string().max(20).optional(),
      ivaReferencia: z.string().max(80).optional(),
      credito: NUMERO.optional(),
    })
    .strict(),
  async ejecutar({ actor }, { egresoId, ...campos }) {
    aceptado(
      await guardarDatosDelExterior(
        actor,
        egresoId,
        Object.fromEntries(
          Object.entries(campos)
            .filter(([, valor]) => valor !== undefined)
            .map(([clave, valor]) => [clave, String(valor)]),
        ),
      ),
    );
    return { ok: true as const };
  },
});

export const aplicarAtajoFiscal = definirOperacion({
  nombre: "egresos.aplicar_atajo_fiscal",
  descripcion:
    "Completa el desglose fiscal de un egreso desde su total con un atajo (factura A al 21 %, factura A al 10,5 % o sin crédito fiscal). Reemplaza el desglose que había.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      egresoId: ID,
      atajo: z.enum(["factura_a_21", "factura_a_105", "sin_credito"]),
    })
    .strict(),
  async ejecutar({ actor }, { egresoId, atajo }) {
    await armado().detalleFiscal.aplicarAtajo(actor, egresoId, atajo);
    return { ok: true as const };
  },
});

export const listarEgresos = definirOperacion({
  nombre: "egresos.listar",
  descripcion:
    "Lista los egresos del período con búsqueda, orden y página, como la pantalla de Egresos. Cada fila trae si tiene saldo por pagar, si le falta el detalle fiscal, si le falta el archivo del comprobante (sinComprobante: factura, tique, nota o liquidación A sin documento) y el gasto recurrente que lo generó. Con sinComprobante: true, solo los que no tienen el archivo. Genera antes los egresos de los gastos recurrentes que ya tocan.",
  tipo: "lectura",
  usaIa: false,
  entrada: z
    .object({
      buscar: z.string().max(100).optional(),
      orden: z.string().max(40).optional(),
      direccion: z.enum(["asc", "desc"]).optional(),
      pagina: z.union([z.number().int().min(1), z.string().max(10)]).optional(),
      ...PARAMETROS_DE_PERIODO,
      proveedorId: ID.optional(),
      centroCostoId: ID.optional(),
      sinComprobante: z.boolean().optional(),
    })
    .strict(),
  async ejecutar(
    _llamador,
    { proveedorId, centroCostoId, sinComprobante, ...entrada },
  ) {
    await generarPendientes();
    const listado = await armado().abm.listar(
      EGRESOS,
      sinAusentes({
        ...entrada,
        proveedorId,
        centroCostoId,
        sinComprobante: sinComprobante === true ? MARCADA : undefined,
      }),
    );
    const faltaArchivo = new Set(
      listado.registros
        .filter(({ valor }) => sinArchivoDelComprobante(valor))
        .map(({ valor }) => String(valor.id)),
    );
    const ids = listado.registros.map(({ valor }) => String(valor.id));
    const deGasto = new Map(
      (
        await armado().prisma.egreso.findMany({
          where: { id: { in: ids }, gastoRecurrenteId: { not: null } },
          select: { id: true, gastoRecurrenteId: true },
        })
      ).map(({ id, gastoRecurrenteId }) => [id, gastoRecurrenteId ?? null]),
    );
    const pendientes = new Set(await armado().pagos.pendientes());
    const sinDetalle = await armado().detalleFiscal.sinDetalle(ids);
    return {
      cabeceras: cabecerasDe(EGRESOS),
      total: listado.total,
      pagina: listado.pagina,
      paginas: listado.paginas,
      periodo: jsonPlano(listado.periodo),
      filas: ids.map((id) => ({
        id,
        celdas: listado.celdas[id] ?? [],
        conSaldo: pendientes.has(id),
        sinDetalleFiscal: sinDetalle.has(id),
        sinComprobante: faltaArchivo.has(id),
        gastoRecurrenteId: deGasto.get(id) ?? null,
      })),
    };
  },
});

export const verPagosDeEgreso = definirOperacion({
  nombre: "egresos.ver_pagos",
  descripcion:
    "Muestra un egreso con su saldo, sus pagos y las cuentas desde las que se puede pagar.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object({ egresoId: ID }).strict(),
  async ejecutar(_llamador, { egresoId }) {
    return jsonPlano(await armado().pagos.detalle(egresoId));
  },
});

export const verDetalleFiscal = definirOperacion({
  nombre: "egresos.ver_detalle_fiscal",
  descripcion:
    "Muestra el detalle fiscal de un egreso: comprobante, período, líneas del desglose, crédito fiscal y avisos.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object({ egresoId: ID }).strict(),
  async ejecutar(_llamador, { egresoId }) {
    return jsonPlano(await armado().detalleFiscal.ver(egresoId));
  },
});

export const egresosPorPagar = definirOperacion({
  nombre: "egresos.por_pagar",
  descripcion:
    "Lista los egresos con saldo por pagar, por vencimiento, con lo vencido arriba y los saldos por moneda. Admite incluir los ya pagados, filtrar por proveedor o solo vencidos.",
  tipo: "lectura",
  usaIa: false,
  entrada: z
    .object({
      pagados: z.enum(["si", ""]).optional(),
      vencidos: z.enum(["1", ""]).optional(),
      proveedor: z.string().max(64).optional(),
      orden: z.string().max(40).optional(),
      direccion: z.enum(["asc", "desc"]).optional(),
      pagina: z.union([z.number().int().min(1), z.string().max(10)]).optional(),
    })
    .strict(),
  async ejecutar(_llamador, entrada) {
    return jsonPlano(await armado().pagos.porPagar(sinAusentes(entrada)));
  },
});

export const egresosPagados = definirOperacion({
  nombre: "egresos.pagado",
  descripcion:
    "Lista los pagos hechos en el período (mes, o desde y hasta en aaaa-mm), en una moneda, con su total.",
  tipo: "lectura",
  usaIa: false,
  entrada: z
    .object({ ...PARAMETROS_DE_PERIODO, moneda: z.string().max(10).optional() })
    .strict(),
  async ejecutar(_llamador, entrada) {
    return jsonPlano(
      await armado().tablero.listados.pagos(sinAusentes(entrada)),
    );
  },
});

export const OPERACIONES_DE_EGRESOS: readonly Operacion[] = [
  registrarPagoDeEgreso,
  anularPagoDeEgreso,
  guardarDetalleFiscal,
  guardarDatosDelExteriorDeEgreso,
  aplicarAtajoFiscal,
  listarEgresos,
  verPagosDeEgreso,
  verDetalleFiscal,
  egresosPorPagar,
  egresosPagados,
];
