/**
 * Los exportes de Impuestos (B2b): el Excel para el contador (una hoja por
 * pestaña), el Libro IVA Digital (ZIP con los cuatro archivos de ancho fijo) y
 * el ZIP del mes (el Excel, el Libro IVA y los PDF de facturas, egresos y
 * certificados). Los documentos que el almacén no tiene se saltean y se listan
 * en `FALTANTES.txt`.
 */

import { COLUMNAS_DE_IMPORTACION } from "../dominio/impuestos/importacion-servicios.ts";
import { armado } from "../infraestructura/arranque/armado.ts";
import { type Celda, crearXlsx, type Hoja } from "./formatos/xlsx.ts";
import { type ArchivoParaZip, crearZip } from "./formatos/zip.ts";
import { type ImpuestosDelMes, libroIvaDigitalDelMes } from "./impuestos.ts";

const c = (centavos: bigint): Celda => ({ centavos });
const pct = (milesimas: number) => `${milesimas / 10} %`;
const texto = (s: string) => new TextEncoder().encode(s);

export function hojasDelExcel(d: ImpuestosDelMes): readonly Hoja[] {
  const { ventas, compras, posicion, iibb, retenciones } = d;
  const vt = ventas.totales;
  const ct = compras.totales;
  const resumen: Hoja = {
    nombre: "Resumen",
    columnas: ["Concepto", "Importe (ARS)"],
    filas: [
      [
        `IVA ${posicion.resultado >= 0n ? "a pagar" : "a favor"}`,
        c(posicion.resultado),
      ],
      ["Débito fiscal", c(posicion.debitoFiscal)],
      ["Crédito fiscal", c(posicion.creditoFiscal)],
      ["Crédito por importación de servicios", c(posicion.creditoImportacion)],
      ["Base imponible de IIBB (neto de ventas)", c(vt.neto)],
      ...iibb.filas.map((f): Celda[] => [
        `IIBB ${f.jurisdiccion ?? "sin jurisdicción"}: saldo`,
        f.saldo === null ? "sin calcular" : c(f.saldo),
      ]),
      ["Retenciones y percepciones sufridas", c(retenciones.total)],
    ],
    negritas: [0],
  };
  const hojaVentas: Hoja = {
    nombre: "Ventas",
    columnas: [
      "Fecha",
      "Tipo",
      "Número",
      "Cliente",
      "CUIT",
      "Condición IVA",
      "Neto gravado",
      "Alícuota",
      "IVA",
      "No gravado",
      "Exento",
      "Total",
      "Moneda",
      "Tipo de cambio",
      "Total en moneda original",
    ],
    filas: [
      ...ventas.filas.map((f): Celda[] => [
        f.fecha,
        f.tipo,
        f.numero,
        f.cliente,
        f.cuit,
        f.condicionIva ?? "",
        c(f.netoGravado),
        pct(f.alicuotaMilesimas),
        c(f.iva),
        c(f.noGravado),
        c(f.exento),
        c(f.total),
        f.moneda,
        f.cambio === null
          ? ""
          : Number(
              (
                Number(f.cambio.numerador) / Number(f.cambio.denominador)
              ).toFixed(4),
            ),
        c(f.totalOriginal),
      ]),
      [
        "Totales",
        "",
        "",
        "",
        "",
        "",
        c(vt.netoGravado),
        "",
        c(vt.iva),
        c(vt.noGravado),
        c(vt.exento),
        c(vt.total),
      ],
    ],
    negritas: [ventas.filas.length],
  };
  const hojaCompras: Hoja = {
    nombre: "Compras",
    columnas: [
      "Fecha",
      "Tipo",
      "Número",
      "Proveedor",
      "CUIT",
      "Neto 21",
      "Neto 10,5",
      "Neto 27",
      "Neto 5",
      "Neto 2,5",
      "IVA 21",
      "IVA 10,5",
      "IVA 27",
      "IVA 5",
      "IVA 2,5",
      "No gravado",
      "Exento",
      "Percepción IVA",
      "Percepción IIBB",
      "Otros",
      "Total",
      "Crédito fiscal",
      "Observación",
    ],
    filas: [
      ...compras.filas.map((f): Celda[] => [
        f.fecha,
        f.tipo,
        f.numero,
        f.proveedor,
        f.cuit,
        c(f.neto21),
        c(f.neto105),
        c(f.neto27),
        c(f.neto5),
        c(f.neto25),
        c(f.iva21),
        c(f.iva105),
        c(f.iva27),
        c(f.iva5),
        c(f.iva25),
        c(f.noGravado),
        c(f.exento),
        c(f.percepcionIva),
        c(f.percepcionIibb),
        c(f.impuestosInternos + f.otros),
        c(f.total),
        c(f.creditoFiscal),
        f.sinDetalle
          ? "Sin detalle: no da crédito fiscal"
          : f.sinTipoDeCambio
            ? "Sin tipo de cambio"
            : "",
      ]),
      [
        "Totales",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        c(ct.noGravado),
        c(ct.exento),
        c(ct.percepcionIva),
        c(ct.percepcionIibb),
        c(ct.otros),
        c(ct.total),
        c(ct.creditoFiscal),
      ],
    ],
    negritas: [compras.filas.length],
  };
  const hojaIva: Hoja = {
    nombre: "IVA",
    columnas: ["Línea", "Importe (ARS)"],
    filas: [
      ["Débito fiscal (ventas)", c(posicion.debitoFiscal)],
      ["Crédito fiscal (compras)", c(posicion.creditoFiscal)],
      ["Crédito por importación de servicios", c(posicion.creditoImportacion)],
      ["Saldo técnico", c(posicion.saldoTecnico)],
      ["Retenciones de IVA sufridas", c(posicion.retencionesIva)],
      ["Percepciones de IVA", c(posicion.percepcionesIva)],
      ["Saldo de libre disponibilidad", c(posicion.saldoLibreDisponibilidad)],
      ["Saldo a favor del mes anterior", c(posicion.saldoAFavorAnterior)],
      [
        posicion.resultado >= 0n ? "IVA a pagar" : "Saldo a favor",
        c(posicion.resultado),
      ],
    ],
    negritas: [8],
  };
  const hojaImportacion: Hoja = {
    nombre: "Importación de servicios",
    columnas: [...COLUMNAS_DE_IMPORTACION],
    filas: [
      ...d.importacion.filas.map((f): Celda[] => [
        f.tipo,
        f.descripcion,
        f.numero,
        f.fecha,
        c(f.montoOriginal),
        f.codigoMoneda,
        f.cambio === null
          ? ""
          : Number(
              (
                Number(f.cambio.numerador) / Number(f.cambio.denominador)
              ).toFixed(4),
            ),
        f.cuitPais,
        f.nif,
        f.proveedor,
        pct(f.alicuotaMilesimas),
        f.fechaIngreso,
        c(f.montoIngresado),
        c(f.creditoComputable),
        f.cuitEntidad,
        f.referenciaPago,
      ]),
      [
        "Totales",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        c(d.importacion.creditoFiscal),
      ],
    ],
    negritas: [d.importacion.filas.length],
  };
  const hojaIibb: Hoja = {
    nombre: "IIBB",
    columnas: [
      "Jurisdicción",
      "Base",
      "Coeficiente",
      "Alícuota",
      "Impuesto",
      "Retenciones",
      "Percepciones",
      "Saldo",
    ],
    filas: iibb.filas.map((f): Celda[] => [
      f.jurisdiccion ?? "Sin jurisdicción",
      f.base === null ? "sin calcular" : c(f.base),
      f.coeficiente === null ? "" : `${(f.coeficiente / 100).toFixed(2)} %`,
      f.alicuota === null ? "" : `${(f.alicuota / 100).toFixed(2)} %`,
      f.impuesto === null ? "sin calcular" : c(f.impuesto),
      c(f.retenciones),
      c(f.percepciones),
      f.saldo === null ? "sin calcular" : c(f.saldo),
    ]),
  };
  const hojaRetenciones: Hoja = {
    nombre: "Retenciones",
    columnas: [
      "Fecha",
      "Origen",
      "Tipo",
      "Jurisdicción",
      "Certificado",
      "Cliente/Proveedor",
      "Comprobante",
      "Importe (ARS)",
    ],
    filas: [
      ...retenciones.filas.map((f): Celda[] => [
        f.fecha,
        f.origen,
        f.tipo,
        f.jurisdiccion ?? "",
        f.certificado ?? "",
        f.contraparte,
        f.comprobante,
        c(f.importe),
      ]),
      ["Total", "", "", "", "", "", "", c(retenciones.total)],
    ],
    negritas: [retenciones.filas.length],
  };
  return [
    resumen,
    hojaVentas,
    hojaCompras,
    hojaImportacion,
    hojaIva,
    hojaIibb,
    hojaRetenciones,
  ];
}

export const excelDelMes = (d: ImpuestosDelMes): Buffer =>
  crearXlsx(hojasDelExcel(d));

export function archivosDelLibroIva(d: ImpuestosDelMes): ArchivoParaZip[] {
  const libro = libroIvaDigitalDelMes(d);
  const aa = d.mes.replace("-", "");
  const archivos: ArchivoParaZip[] = [
    {
      ruta: `LIBRO_IVA_DIGITAL_VENTAS_CBTE_${aa}.txt`,
      bytes: texto(libro.ventasComprobantes),
    },
    {
      ruta: `LIBRO_IVA_DIGITAL_VENTAS_ALICUOTAS_${aa}.txt`,
      bytes: texto(libro.ventasAlicuotas),
    },
    {
      ruta: `LIBRO_IVA_DIGITAL_COMPRAS_CBTE_${aa}.txt`,
      bytes: texto(libro.comprasComprobantes),
    },
    {
      ruta: `LIBRO_IVA_DIGITAL_COMPRAS_ALICUOTAS_${aa}.txt`,
      bytes: texto(libro.comprasAlicuotas),
    },
  ];
  if (libro.omitidos.length > 0) {
    archivos.push({
      ruta: "OMITIDOS.txt",
      bytes: texto(
        `Comprobantes que no entraron al Libro IVA Digital:\r\n${libro.omitidos
          .map((o) => `- ${o.libro}: ${o.referencia} (${o.motivo})`)
          .join("\r\n")}\r\n`,
      ),
    });
  }
  return archivos;
}

export const libroIvaDelMes = (d: ImpuestosDelMes): Buffer =>
  crearZip(archivosDelLibroIva(d));

/** El nombre sin sorpresas para un ZIP: sin barras ni caracteres raros. */
const limpio = (s: string) =>
  s.replace(/[^\p{L}\p{N}._-]+/gu, "_").slice(0, 80);

export async function zipDelMes(d: ImpuestosDelMes): Promise<Buffer> {
  const archivos: ArchivoParaZip[] = [
    { ruta: `SeisM-impuestos-${d.mes}.xlsx`, bytes: excelDelMes(d) },
    ...archivosDelLibroIva(d).map((a) => ({
      ...a,
      ruta: `libro-iva/${a.ruta}`,
    })),
  ];
  const faltantes: string[] = [];
  const nombres = new Set<string>();
  for (const doc of d.documentos) {
    try {
      const { nombre, bytes } = await armado().documentos.descargar(
        doc.documentoId,
      );
      const punto = nombre.lastIndexOf(".");
      const extension = punto > 0 ? limpio(nombre.slice(punto)) : "";
      let ruta = `${doc.carpeta}/${limpio(doc.referencia)}${extension}`;
      for (let n = 2; nombres.has(ruta); n++) {
        ruta = `${doc.carpeta}/${limpio(doc.referencia)}-${n}${extension}`;
      }
      nombres.add(ruta);
      archivos.push({ ruta, bytes });
    } catch {
      faltantes.push(
        `${doc.carpeta}: ${doc.referencia} (documento ${doc.documentoId})`,
      );
    }
  }
  if (faltantes.length > 0) {
    archivos.push({
      ruta: "FALTANTES.txt",
      bytes: texto(
        `Documentos que no se pudieron incluir (no están en el almacén):\r\n${faltantes.map((f) => `- ${f}`).join("\r\n")}\r\n`,
      ),
    });
  }
  return crearZip(archivos);
}
