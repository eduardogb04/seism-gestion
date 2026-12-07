import { nombreDeJurisdiccion } from "../dominio/compartido/fiscal.ts";
import {
  crearImporte,
  formatearImporte,
} from "../dominio/compartido/importe.ts";
import {
  armarFaltantes,
  type Faltante,
  faltantesDeBancos,
  nombreDeComprobante,
} from "../dominio/impuestos/cierre.ts";
import { enlaceDeVencimiento } from "../dominio/impuestos/obligaciones.ts";
import { armado } from "../infraestructura/arranque/armado.ts";
import { type ArchivoParaZip, crearZip } from "./formatos/zip.ts";
import {
  desplazarMes,
  type ImpuestosDelMes,
  type ItemParaRevisar,
} from "./impuestos.ts";
import { archivosDelLibroIva, excelDelMes } from "./impuestos-exporte.ts";
import { aDiaFiscal, fechaFiscal } from "./obligaciones.ts";

const TOPE_ADJUNTOS = 200 * 1024 * 1024;
const codificar = (s: string) => new TextEncoder().encode(s);
const enlaceDocumento = (id: string) => `/documentos/${id}`;
const enlaceFactura = (id: string) => `/servicios/facturas/${id}`;

const DOCUMENTO = {
  id: true,
  nombre: true,
  tamano: true,
  eliminadoEn: true,
} as const;

type Documento = {
  readonly id: string;
  readonly nombre: string;
  readonly tamano: number;
  readonly eliminadoEn: Date | null;
};

type Adjunto = {
  readonly documento: Documento;
  readonly fecha: string;
  readonly tipo: string;
  readonly contraparte: string;
  readonly numero: string | null;
};

function paraRevisar(r: ImpuestosDelMes["paraRevisar"]): Faltante[] {
  const grupo = (motivo: string, items: readonly ItemParaRevisar[]) =>
    items.map((item) => ({ ...item, motivo }));
  return [
    ...grupo(
      "Factura sin letra, punto de venta o número",
      r.facturasSinNumeracion,
    ),
    ...grupo("Factura en dólares sin tipo de cambio", r.facturasSinCambio),
    ...grupo("Egreso A sin desglose", r.egresosASinDesglose),
    ...grupo("Factura del exterior sin IVA ingresado", r.importacionSinIva),
    ...grupo("Cobro con retención sin detalle", r.retencionesSinDetalle),
    ...grupo(
      "Retención o percepción de IIBB sin jurisdicción",
      r.retencionesIibbSinJurisdiccion,
    ),
    ...grupo("Egreso sin tipo de comprobante", r.detalleEgresosSinTipo),
  ];
}

export async function prepararCierre(datos: ImpuestosDelMes) {
  const { prisma } = armado();
  const mes = datos.mes;
  const fecha = {
    gte: fechaFiscal(`${mes}-01`),
    lt: fechaFiscal(`${desplazarMes(mes, 1)}-01`),
  };
  const [egresos, facturas, cobros, vencimientos, cuentas] = await Promise.all([
    prisma.egreso.findMany({
      where: { eliminadoEn: null, fecha },
      include: { proveedor: true, comprobante: { select: DOCUMENTO } },
      orderBy: [{ fecha: "asc" }, { id: "asc" }],
    }),
    prisma.factura.findMany({
      where: { eliminadoEn: null, motivoAnulacion: null, fecha },
      include: {
        servicio: { include: { cliente: true } },
        documento: { select: DOCUMENTO },
      },
      orderBy: [{ fecha: "asc" }, { id: "asc" }],
    }),
    prisma.cobro.findMany({
      where: {
        eliminadoEn: null,
        fecha,
        factura: { eliminadoEn: null, motivoAnulacion: null },
        OR: [
          { retencionCentavos: { gt: 0n } },
          {
            retenciones: {
              some: { eliminadoEn: null, importeCentavos: { gt: 0n } },
            },
          },
        ],
      },
      include: {
        factura: { include: { servicio: { include: { cliente: true } } } },
        retenciones: {
          where: { eliminadoEn: null, importeCentavos: { gt: 0n } },
          include: { documento: { select: DOCUMENTO } },
          orderBy: { id: "asc" },
        },
      },
      orderBy: [{ fecha: "asc" }, { id: "asc" }],
    }),
    prisma.obligacionVencimiento.findMany({
      where: { periodo: mes, presentadoEn: null },
      include: { obligacion: true },
      orderBy: [{ fecha: "asc" }, { id: "asc" }],
    }),
    prisma.cuenta.findMany({
      where: { activa: true, eliminadoEn: null, lotesExtracto: { some: {} } },
      select: {
        id: true,
        nombre: true,
        _count: {
          select: {
            lineasExtracto: {
              where: {
                fecha,
                eliminadoEn: null,
                estado: { in: ["pendiente", "posible_repetida"] },
                vinculos: { none: { conciliacion: { eliminadoEn: null } } },
              },
            },
          },
        },
      },
      orderBy: [{ nombre: "asc" }, { id: "asc" }],
    }),
  ]);

  const adjuntos: Adjunto[] = [];
  const faltantes: Faltante[] = [];
  const vistos = new Set<string>();
  function adjuntar(
    documento: Documento | null,
    datos: Omit<Adjunto, "documento">,
  ): boolean {
    if (documento === null || documento.eliminadoEn !== null) return false;
    if (!vistos.has(documento.id)) {
      adjuntos.push({ documento, ...datos });
      vistos.add(documento.id);
    }
    return true;
  }

  for (const e of egresos) {
    if (
      !adjuntar(e.comprobante, {
        fecha: aDiaFiscal(e.fecha),
        tipo: "egreso",
        contraparte: e.proveedor?.razonSocial ?? e.concepto,
        numero: e.numeroComprobante,
      })
    ) {
      faltantes.push({
        motivo: "Egreso sin comprobante adjunto",
        texto: e.concepto,
        enlace: `/egresos/${e.id}`,
      });
    }
  }

  for (const f of facturas) {
    const contraparte = f.servicio.cliente.razonSocial;
    const numero =
      f.puntoVenta !== null && f.numeroComprobante !== null
        ? `${String(f.puntoVenta).padStart(4, "0")}-${String(f.numeroComprobante).padStart(8, "0")}`
        : f.numero.trim() || null;
    adjuntar(f.documento, {
      fecha: aDiaFiscal(f.fecha),
      tipo: f.tipo,
      contraparte,
      numero,
    });
    if (f.numeroComprobante === null || numero === null) {
      faltantes.push({
        motivo: "Factura sin letra, punto de venta o número",
        texto: `${contraparte} · ${f.numero}`,
        enlace: enlaceFactura(f.id),
      });
    }
  }

  for (const c of cobros) {
    const contraparte = c.factura.servicio.cliente.razonSocial;
    let incompleto = c.retenciones.length === 0;
    for (const r of c.retenciones) {
      if (
        !adjuntar(r.documento, {
          fecha: aDiaFiscal(r.fecha),
          tipo: "certificado",
          contraparte,
          numero: r.certificadoNumero ?? c.factura.numero,
        })
      )
        incompleto = true;
    }
    if (incompleto) {
      faltantes.push({
        motivo: "Cobro con retención sin certificado adjunto",
        texto: `${contraparte} · ${c.factura.numero} · ${aDiaFiscal(c.fecha)}`,
        enlace: enlaceFactura(c.facturaId),
        referencia: c.id,
      });
    }
  }

  for (const v of vencimientos) {
    faltantes.push({
      motivo: "Obligación sin presentar",
      texto: `${v.obligacion.nombre} · ${v.periodo}`,
      enlace: enlaceDeVencimiento(v.id, v.periodo),
    });
  }

  return {
    faltantes: armarFaltantes(
      paraRevisar(datos.paraRevisar),
      faltantes,
      faltantesDeBancos(
        mes,
        cuentas.map(({ id, nombre, _count }) => ({
          id,
          nombre,
          pendientes: _count.lineasExtracto,
        })),
      ),
    ),
    adjuntos,
    soloLibros:
      adjuntos.reduce((suma, { documento }) => suma + documento.tamano, 0) >
      TOPE_ADJUNTOS,
  };
}

const enPesos = (centavos: bigint) =>
  formatearImporte(crearImporte(centavos, "ARS"));

function resumenDelMes(datos: ImpuestosDelMes, faltantes: readonly Faltante[]) {
  const { posicion, iibb, retenciones } = datos;
  return [
    `Cierre de mes · ${datos.mes}`,
    "",
    "Posición de IVA",
    `Débito fiscal: ${enPesos(posicion.debitoFiscal)}`,
    `Crédito fiscal: ${enPesos(posicion.creditoFiscal)}`,
    `Crédito por importación: ${enPesos(posicion.creditoImportacion)}`,
    `Retenciones: ${enPesos(posicion.retencionesIva)}`,
    `Percepciones: ${enPesos(posicion.percepcionesIva)}`,
    `Saldo a favor anterior: ${enPesos(posicion.saldoAFavorAnterior)}`,
    posicion.resultado >= 0n
      ? `A pagar: ${enPesos(posicion.resultado)}`
      : `A favor: ${enPesos(-posicion.resultado)}`,
    "",
    "Ingresos Brutos por jurisdicción",
    ...iibb.filas.map(
      (f) =>
        `${nombreDeJurisdiccion(f.jurisdiccion ?? "Sin jurisdicción")}: ${f.saldo === null ? "sin calcular" : enPesos(f.saldo)}`,
    ),
    "",
    `Retenciones y percepciones: ${enPesos(retenciones.total)}`,
    ...retenciones.filas.map(
      (f) =>
        `- ${f.fecha} · ${f.origen} ${f.tipo} · ${f.contraparte} · ${enPesos(f.importe)}`,
    ),
    "",
    `Faltantes (${faltantes.length})`,
    ...faltantes.map((f) => `- ${f.motivo}: ${f.texto} (${f.enlace})`),
    "",
  ].join("\r\n");
}

export async function armarPaquete(
  datos: ImpuestosDelMes,
  cierre: Awaited<ReturnType<typeof prepararCierre>>,
) {
  const archivos: ArchivoParaZip[] = [
    { ruta: `SeisM-impuestos-${datos.mes}.xlsx`, bytes: excelDelMes(datos) },
    ...archivosDelLibroIva(datos).map((a) => ({
      ...a,
      ruta: `libro-iva/${a.ruta}`,
    })),
  ];
  const comprobantes: ArchivoParaZip[] = [];
  const faltantes = [...cierre.faltantes];
  const lista: string[] = [];
  const usados = new Set<string>();
  let soloLibros = cierre.soloLibros;
  let peso = 0;
  for (const adjunto of cierre.adjuntos) {
    const { id, nombre } = adjunto.documento;
    const base = nombreDeComprobante({ ...adjunto, nombre });
    const punto = /\.[a-z0-9]{1,12}$/i.exec(base)?.index ?? base.length;
    let candidato = base;
    for (let n = 2; usados.has(candidato.toLowerCase()); n++) {
      candidato = `${base.slice(0, punto)}-${n}${base.slice(punto)}`;
    }
    usados.add(candidato.toLowerCase());
    lista.push(`- ${candidato} · ${enlaceDocumento(id)}`);
    if (soloLibros) continue;

    try {
      const { bytes } = await armado().documentos.descargar(id);
      peso += bytes.length;
      if (peso > TOPE_ADJUNTOS) {
        soloLibros = true;
        comprobantes.length = 0;
      } else {
        comprobantes.push({ ruta: `comprobantes/${candidato}`, bytes });
      }
    } catch {
      faltantes.push({
        motivo: "Comprobante no disponible en el almacén",
        texto: candidato,
        enlace: enlaceDocumento(id),
      });
    }
  }
  if (soloLibros) {
    archivos.push({
      ruta: "comprobantes/enlaces.txt",
      bytes: codificar(
        [
          "Comprobantes del mes (los adjuntos superan 200 MB).",
          "",
          ...lista,
          "",
        ].join("\r\n"),
      ),
    });
  } else {
    archivos.push(...comprobantes);
  }
  archivos.push({
    ruta: "resumen.txt",
    bytes: codificar(resumenDelMes(datos, faltantes)),
  });
  return { zip: crearZip(archivos), soloLibros, faltantes };
}

export function ultimoCierre(periodo: string) {
  return armado().prisma.cierreDeMes.findFirst({
    where: { periodo },
    include: { cerradoPor: { select: { nombre: true, email: true } } },
    orderBy: [{ cerradoEn: "desc" }, { id: "desc" }],
  });
}
