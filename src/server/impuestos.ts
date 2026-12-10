/**
 * Impuestos (B2b): lee de la base lo del mes (facturas, notas, egresos con
 * comprobante, cobros con retenciones) y arma con el dominio los libros de IVA,
 * la posición de IVA, Ingresos Brutos, las retenciones y la lista «Para
 * revisar». La configuración es la clave `impuestos` de `configuracion` (JSON).
 * Solo administradores: lo exige quien llama.
 */

import type { Actor } from "../dominio/compartido/actor.ts";
import { redondearMitadLejosDelCero } from "../dominio/compartido/importe.ts";
import {
  armarImportacion,
  type EgresoDeImportacion,
  type FilaDeImportacion,
  filasDeImportacion,
  type LibroDeImportacion,
} from "../dominio/impuestos/importacion-servicios.ts";
import {
  type ConfiguracionImpuestos,
  calcularIibb,
  escribirConfiguracionImpuestos,
  leerConfiguracionImpuestos,
  type ResultadoDeIibb,
} from "../dominio/impuestos/ingresos-brutos.ts";
import {
  armarLibroDeCompras,
  type EgresoDeCompra,
  type FilaDeCompra,
  type LibroDeCompras,
  periodoDeCompra,
} from "../dominio/impuestos/libro-compras.ts";
import {
  armarLibroIvaDigital,
  type LibroIvaDigital,
} from "../dominio/impuestos/libro-iva-digital.ts";
import {
  armarLibroDeVentas,
  type ComprobanteDeVenta,
  type FilaDeVenta,
  type LibroDeVentas,
} from "../dominio/impuestos/libro-ventas.ts";
import {
  aPesos,
  desplazarMes,
  mesDelDia,
  mesesEntre,
} from "../dominio/impuestos/pesos.ts";
import {
  encadenarPosiciones,
  type PosicionDeIva,
} from "../dominio/impuestos/posicion-iva.ts";
import {
  armarRetenciones,
  type CobroConRetencion,
  type ItemParaRevisar,
  type ParaRevisar,
  type RetencionesDelMes,
} from "../dominio/impuestos/retenciones-sufridas.ts";
import { armado } from "../infraestructura/arranque/armado.ts";

export {
  CONFIGURACION_POR_DEFECTO,
  type ConfiguracionImpuestos,
} from "../dominio/impuestos/ingresos-brutos.ts";
export { desplazarMes } from "../dominio/impuestos/pesos.ts";
export type {
  FilaDeCompra,
  FilaDeImportacion,
  FilaDeVenta,
  ItemParaRevisar,
  ParaRevisar,
  PosicionDeIva,
  ResultadoDeIibb,
};

const CLAVE = "impuestos";
/** Cuántos meses como máximo se encadena el saldo a favor de IVA. */
const MAXIMO_DE_MESES = 36;

const aDia = (fecha: Date) => fecha.toISOString().slice(0, 10);
const inicioDelMes = (mes: string) => new Date(`${mes}-01T00:00:00.000Z`);

const cambioDe = (
  numerador: bigint | null,
  denominador: bigint | null,
): { numerador: bigint; denominador: bigint } | null =>
  numerador === null || denominador === null
    ? null
    : { numerador, denominador };

export async function leerConfiguracion(): Promise<ConfiguracionImpuestos> {
  const { prisma } = armado();
  const fila = await prisma.configuracion.findUnique({
    where: { clave: CLAVE },
  });
  return leerConfiguracionImpuestos(fila === null ? null : fila.valor);
}

export async function guardarConfiguracion(
  actor: Actor,
  config: ConfiguracionImpuestos,
): Promise<void> {
  const { prisma } = armado();
  const valor = escribirConfiguracionImpuestos(config);
  const usuario = actor.tipo === "persona" ? actor.usuarioId : null;
  await prisma.configuracion.upsert({
    where: { clave: CLAVE },
    create: { clave: CLAVE, valor, actualizadoPor: usuario },
    update: { valor, actualizadoPor: usuario },
  });
}

export interface DocumentoDelMes {
  readonly carpeta: "facturas" | "egresos" | "certificados";
  /** Para el nombre del archivo dentro del ZIP. */
  readonly referencia: string;
  readonly documentoId: string;
}

export interface ImpuestosDelMes {
  readonly mes: string;
  readonly configuracion: ConfiguracionImpuestos;
  readonly ventas: LibroDeVentas;
  readonly compras: LibroDeCompras;
  readonly ley25413Centavos: bigint;
  readonly ley25413Computable: bigint;
  /** Las facturas del exterior que computan su crédito este mes (B3). */
  readonly importacion: LibroDeImportacion;
  readonly posicion: PosicionDeIva;
  /** Las posiciones encadenadas hasta el mes, por si se quiere ver el arrastre. */
  readonly saldoAnteriorEncadenado: boolean;
  readonly iibb: ResultadoDeIibb;
  readonly retenciones: RetencionesDelMes;
  readonly paraRevisar: ParaRevisar;
  readonly documentos: readonly DocumentoDelMes[];
}

type Rango = { readonly desde: string; readonly hasta: string };

async function leerVentas(rango: Rango) {
  const { prisma } = armado();
  const facturas = await prisma.factura.findMany({
    where: {
      eliminadoEn: null,
      motivoAnulacion: null,
      fecha: {
        gte: inicioDelMes(rango.desde),
        lt: inicioDelMes(desplazarMes(rango.hasta, 1)),
      },
    },
    include: { servicio: { include: { cliente: true } } },
  });
  const documentos = new Map<string, string | null>();
  const comprobantes: ComprobanteDeVenta[] = facturas.map((f) => {
    documentos.set(f.id, f.documentoId);
    return {
      id: f.id,
      tipo: f.tipo,
      fecha: aDia(f.fecha),
      letra: f.letra,
      puntoVenta: f.puntoVenta,
      numeroComprobante: f.numeroComprobante,
      numeroTexto: f.numero,
      cliente: f.servicio.cliente.razonSocial,
      cuit: f.servicio.cliente.cuit,
      condicionIva: f.condicionIvaCliente ?? f.servicio.cliente.condicionIva,
      netoCentavos: f.importeCentavos,
      moneda: f.importeMoneda,
      alicuotaMilesimas: f.alicuotaIva,
      cambio: cambioDe(f.cambioNumerador, f.cambioDenominador),
    };
  });
  return { comprobantes, documentos };
}

async function leerCompras(rango: Rango) {
  const { prisma } = armado();
  const desde = inicioDelMes(rango.desde);
  const hasta = inicioDelMes(desplazarMes(rango.hasta, 1));
  const egresos = await prisma.egreso.findMany({
    where: {
      eliminadoEn: null,
      OR: [
        { periodoFiscal: { gte: rango.desde, lte: rango.hasta } },
        { periodoFiscal: null, fecha: { gte: desde, lt: hasta } },
      ],
    },
    include: {
      proveedor: true,
      importes: { where: { eliminadoEn: null } },
    },
  });
  const conTipo: EgresoDeCompra[] = egresos.map((e) => ({
    id: e.id,
    fecha: aDia(e.fecha),
    periodoFiscal: e.periodoFiscal,
    tipoComprobante: e.tipoComprobante,
    puntoVenta: e.puntoVenta,
    numeroFiscal: e.numeroComprobanteFiscal,
    numeroTexto: e.numeroComprobante,
    proveedor: e.proveedor?.razonSocial ?? e.concepto,
    cuit: e.proveedor?.cuit ?? null,
    importeCentavos: e.importeCentavos,
    moneda: e.importeMoneda,
    cambio: cambioDe(e.cambioNumerador, e.cambioDenominador),
    desglose: e.importes.map((i) => ({
      concepto: i.concepto,
      jurisdiccion: i.jurisdiccion,
      centavos: i.importeCentavos,
    })),
    comprobanteId: e.comprobanteId,
  }));
  return {
    egresos: conTipo,
    sinTipo: egresos
      .filter((e) => e.tipoComprobante === null)
      .map((e) => ({
        mes: e.periodoFiscal ?? mesDelDia(aDia(e.fecha)),
        id: e.id,
        concepto: e.concepto,
      })),
  };
}

/** Todas las facturas del exterior vigentes: son pocas y su mes de crédito depende del pago. */
async function leerImportaciones(): Promise<readonly FilaDeImportacion[]> {
  const { prisma } = armado();
  const egresos = await prisma.egreso.findMany({
    where: { eliminadoEn: null, tipoComprobante: "factura_exterior" },
    include: {
      proveedor: true,
      exterior: true,
      importes: { where: { eliminadoEn: null } },
      pagos: {
        where: { eliminadoEn: null },
        orderBy: { fecha: "asc" },
        take: 1,
      },
    },
  });
  const datos: EgresoDeImportacion[] = egresos.map((e) => ({
    id: e.id,
    fecha: aDia(e.fecha),
    periodoFiscal: e.periodoFiscal,
    fechaDePago: e.pagos[0] === undefined ? null : aDia(e.pagos[0].fecha),
    concepto: e.concepto,
    numeroTexto: e.numeroComprobante,
    proveedor: e.proveedor?.razonSocial ?? "",
    importeCentavos: e.importeCentavos,
    moneda: e.importeMoneda,
    cambio: cambioDe(e.cambioNumerador, e.cambioDenominador),
    desglose: e.importes.map((i) => ({
      concepto: i.concepto,
      jurisdiccion: i.jurisdiccion,
      centavos: i.importeCentavos,
    })),
    comprobanteId: e.comprobanteId,
    pais: e.exterior?.pais ?? null,
    cuitPais: e.exterior?.cuitPais ?? null,
    nif: e.exterior?.nif ?? null,
    ivaForma: e.exterior?.ivaForma ?? null,
    ivaFecha: e.exterior?.ivaFecha == null ? null : aDia(e.exterior.ivaFecha),
    ivaImporteCentavos: e.exterior?.ivaImporteCentavos ?? null,
    ivaCuitEntidad: e.exterior?.ivaCuitEntidad ?? null,
    ivaReferencia: e.exterior?.ivaReferencia ?? null,
    creditoCentavos: e.exterior?.creditoCentavos ?? null,
  }));
  return filasDeImportacion(datos);
}

async function leerCobros(rango: Rango): Promise<CobroConRetencion[]> {
  const { prisma } = armado();
  const cobros = await prisma.cobro.findMany({
    where: {
      eliminadoEn: null,
      fecha: {
        gte: inicioDelMes(rango.desde),
        lt: inicioDelMes(desplazarMes(rango.hasta, 1)),
      },
      factura: { eliminadoEn: null },
      OR: [
        { retencionCentavos: { gt: 0n } },
        { retenciones: { some: { eliminadoEn: null } } },
      ],
    },
    include: {
      factura: { include: { servicio: { include: { cliente: true } } } },
      retenciones: { where: { eliminadoEn: null } },
    },
  });
  return cobros.map((c) => ({
    cobroId: c.id,
    facturaId: c.facturaId,
    facturaNumero:
      c.factura.letra !== null &&
      c.factura.puntoVenta !== null &&
      c.factura.numeroComprobante !== null
        ? `${c.factura.letra} ${String(c.factura.puntoVenta).padStart(4, "0")}-${String(c.factura.numeroComprobante).padStart(8, "0")}`
        : c.factura.numero,
    cliente: c.factura.servicio.cliente.razonSocial,
    fecha: aDia(c.fecha),
    moneda: c.factura.importeMoneda,
    cambio: cambioDe(c.factura.cambioNumerador, c.factura.cambioDenominador),
    retencionTotalCentavos: c.retencionCentavos,
    retenciones: c.retenciones.map((r) => ({
      tipo: r.tipo,
      jurisdiccion: r.jurisdiccion,
      importeCentavos: r.importeCentavos,
      certificado: r.certificadoNumero,
      documentoId: r.documentoId,
    })),
  }));
}

const item = (texto: string, enlace: string): ItemParaRevisar => ({
  texto,
  enlace,
});

/** Todo lo de un mes `aaaa-mm`, con el saldo de IVA encadenado desde `saldoDesde`. */
export async function leerImpuestosDelMes(
  mes: string,
): Promise<ImpuestosDelMes> {
  const configuracion = await leerConfiguracion();
  const desde =
    configuracion.saldoDesde !== null &&
    configuracion.saldoDesde < mes &&
    mesesEntre(configuracion.saldoDesde, mes).length <= MAXIMO_DE_MESES
      ? configuracion.saldoDesde
      : mes;
  const rango = { desde, hasta: mes };
  const [
    { comprobantes, documentos: docsDeFacturas },
    compras,
    cobros,
    importaciones,
  ] = await Promise.all([
    leerVentas(rango),
    leerCompras(rango),
    leerCobros(rango),
    leerImportaciones(),
  ]);

  const libroDeVentas = (m: string) => armarLibroDeVentas(comprobantes, m);
  const libroDeCompras = (m: string) => armarLibroDeCompras(compras.egresos, m);
  const entradaDe = (m: string) => {
    const v = libroDeVentas(m);
    const c = libroDeCompras(m);
    const r = armarRetenciones(cobros, c.filas, m, importaciones);
    return {
      mes: m,
      debitoFiscal: v.filas.reduce((s, f) => s + f.iva, 0n),
      creditoFiscal: c.totales.creditoFiscal,
      creditoImportacion: armarImportacion(importaciones, m).creditoFiscal,
      retencionesIva: r.retencionesIva,
      percepcionesIva: r.percepcionesIva,
    };
  };
  // El saldo inicial solo rige desde el mes cargado; antes de él, cero.
  const saldoInicial =
    configuracion.saldoDesde !== null && desde === configuracion.saldoDesde
      ? configuracion.saldoInicialIva
      : 0n;
  const posiciones = encadenarPosiciones(entradaDe, desde, mes, saldoInicial);
  const posicion = posiciones[posiciones.length - 1] as PosicionDeIva;

  const ventas = libroDeVentas(mes);
  const libroCompras = libroDeCompras(mes);
  const ley25413Centavos = compras.egresos
    .filter((egreso) => periodoDeCompra(egreso) === mes)
    .flatMap(({ desglose, moneda, cambio }) =>
      desglose
        .filter(({ concepto }) => concepto === "impuesto_ley_25413")
        .map(({ centavos }) => aPesos(centavos, moneda, cambio) ?? 0n),
    )
    .reduce((total, centavos) => total + centavos, 0n);
  const importacion = armarImportacion(importaciones, mes);
  const retenciones = armarRetenciones(
    cobros,
    libroCompras.filas,
    mes,
    importaciones,
  );
  const iibb = calcularIibb(
    configuracion,
    ventas.totales.neto,
    retenciones.retenciones,
    retenciones.percepcionesIibb,
  );

  const egresosSinTipo = compras.sinTipo.filter((e) => e.mes === mes);
  const paraRevisar: ParaRevisar = {
    facturasSinNumeracion: ventas.filas
      .filter((f) => f.sinNumeracion)
      .map((f) =>
        item(`${f.cliente} · ${f.numero}`, `/servicios/facturas/${f.id}`),
      ),
    facturasSinCambio: ventas.filas
      .filter((f) => f.sinTipoDeCambio)
      .map((f) =>
        item(`${f.cliente} · ${f.numero}`, `/servicios/facturas/${f.id}`),
      ),
    egresosASinDesglose: libroCompras.filas
      .filter((f) => f.sinDetalle)
      .map((f) => item(`${f.proveedor} · ${f.numero}`, `/egresos/${f.id}`)),
    retencionesSinDetalle: retenciones.filas
      .filter((f) => f.tipo === "sin_detalle")
      .map((f) => item(`${f.contraparte} · ${f.comprobante}`, f.enlace)),
    retencionesIibbSinJurisdiccion: retenciones.filas
      .filter((f) => f.tipo === "iibb" && f.jurisdiccion === null)
      .map((f) => item(`${f.contraparte} · ${f.comprobante}`, f.enlace)),
    importacionSinIva: importacion.filas
      .filter((f) => f.sinIva)
      .map((f) =>
        item(
          `${f.proveedor} · ${f.numero} (falta el VEP o la percepción)`,
          `/egresos/${f.id}`,
        ),
      ),
    egresosSinTipo: egresosSinTipo.length,
    detalleEgresosSinTipo: egresosSinTipo.map((e) =>
      item(e.concepto, `/egresos/${e.id}`),
    ),
  };

  const documentos: DocumentoDelMes[] = [];
  for (const f of ventas.filas) {
    const id = docsDeFacturas.get(f.id);
    if (id) {
      documentos.push({
        carpeta: "facturas",
        referencia: f.numero,
        documentoId: id,
      });
    }
  }
  for (const f of libroCompras.filas) {
    if (f.comprobanteId !== null) {
      documentos.push({
        carpeta: "egresos",
        referencia: `${f.proveedor} ${f.numero}`.trim(),
        documentoId: f.comprobanteId,
      });
    }
  }
  const vistos = new Set<string>();
  for (const f of retenciones.filas) {
    // Los certificados de retención; los comprobantes de las percepciones ya están en egresos.
    if (f.origen === "retencion" && f.documentoId !== null) {
      if (!vistos.has(f.documentoId)) {
        vistos.add(f.documentoId);
        documentos.push({
          carpeta: "certificados",
          referencia:
            `${f.contraparte} ${f.certificado ?? f.comprobante}`.trim(),
          documentoId: f.documentoId,
        });
      }
    }
  }

  return {
    mes,
    configuracion,
    ventas,
    compras: libroCompras,
    ley25413Centavos,
    ley25413Computable: redondearMitadLejosDelCero(
      ley25413Centavos * 33n,
      100n,
    ),
    importacion,
    posicion,
    saldoAnteriorEncadenado: desde !== mes,
    iibb,
    retenciones,
    paraRevisar,
    documentos,
  };
}

export function libroIvaDigitalDelMes(datos: ImpuestosDelMes): LibroIvaDigital {
  return armarLibroIvaDigital(datos.ventas.filas, datos.compras.filas);
}
