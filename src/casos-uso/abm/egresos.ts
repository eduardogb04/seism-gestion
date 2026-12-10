/** Egresos (F2-03): todo lo que sale, con o sin factura, imputado a un centro de costo. */

import { z } from "zod";
import {
  esNumeroFiscal,
  esPeriodoFiscal,
  periodoFiscalDe,
} from "../../dominio/compartido/fiscal.ts";
import type { Importe, Moneda } from "../../dominio/compartido/importe.ts";
import { MONEDAS } from "../../dominio/compartido/importe.ts";
import { nombreDeComprobante } from "../../dominio/documentos/nombre-de-comprobante.ts";
import {
  erroresDeDesglose,
  esFacturaA,
  pideArchivoDelComprobante,
  TIPOS_DE_COMPROBANTE_EGRESO,
  TIPOS_QUE_PIDEN_ARCHIVO,
} from "../../dominio/egresos/desglose.ts";
import {
  filasDelAtajo,
  lineasEscritas,
  reemplazarDesglose,
} from "../egresos/desglose-de-egreso.ts";
import { rechazosPorPagos } from "../egresos/edicion-con-pagos.ts";
import { rechazosPorServicio } from "../egresos/servicio-del-egreso.ts";
import { cambioVisible } from "./cambio.ts";
import type { DefinicionAbm, Escrito } from "./definicion.ts";
import { cambioDeDocumento, obligatorio, opcional } from "./validaciones.ts";

/**
 * El desglose escrito en el alta: lo que hay que corregir en cada línea y, si
 * las líneas están bien, que cierre con el importe y la moneda del alta (en
 * `desglose`). Sin líneas no hay nada que reprochar: queda «sin detalle fiscal».
 */
function rechazosDelDesglose(
  importe: Importe<Moneda>,
  escrito: Escrito,
): Readonly<Record<string, string>> {
  const { filas, errores } = lineasEscritas(escrito, importe.moneda);
  if (Object.keys(errores).length > 0) {
    return errores;
  }
  const motivos = erroresDeDesglose(importe, filas);
  return motivos.length > 0 ? { desglose: motivos.join(" ") } : {};
}

/** Un comprobante fiscal (factura, tique, nota, liquidación A) que quedó sin su archivo. */
export function sinArchivoDelComprobante(egreso: {
  readonly tipoComprobante: string | null;
  readonly comprobanteId: string | null;
}): boolean {
  return (
    egreso.comprobanteId === null &&
    pideArchivoDelComprobante(egreso.tipoComprobante)
  );
}

export const EGRESOS: DefinicionAbm<"Egreso"> = {
  entidad: "Egreso",
  singular: "egreso",
  plural: "Egresos",
  ruta: "/egresos",
  campos: {
    fecha: { tipo: "fecha", etiqueta: "Fecha" },
    concepto: { tipo: "texto", etiqueta: "Concepto" },
    centroCostoId: {
      tipo: "relacion",
      etiqueta: "Centro de costo",
      entidad: "CentroCosto",
      mostrar: "nombre",
      obligatoria: true,
      soloSi: "activo",
    },
    servicioId: { tipo: "servicio", etiqueta: "Servicio" },
    proveedorId: {
      tipo: "relacion",
      etiqueta: "Proveedor",
      entidad: "Proveedor",
      mostrar: "razonSocial",
    },
    tipoComprobante: {
      tipo: "opcion",
      etiqueta: "Tipo de comprobante",
      opciones: TIPOS_DE_COMPROBANTE_EGRESO,
      opcional: true,
    },
    puntoVenta: {
      tipo: "numero",
      etiqueta: "Punto de venta",
      decimales: 0,
      opcional: true,
    },
    numeroComprobanteFiscal: {
      tipo: "numero",
      etiqueta: "Número",
      decimales: 0,
      opcional: true,
    },
    // El número como texto (antes de B1 era el único). En el alta no se pide:
    // se arma solo con punto de venta y número; en la edición se ve para los
    // egresos viejos que solo tienen este.
    numeroComprobante: {
      tipo: "texto",
      etiqueta: "Número de comprobante (texto)",
      opcional: true,
    },
    periodoFiscal: {
      tipo: "texto",
      etiqueta: "Período fiscal (aaaa-mm, por defecto el mes de la fecha)",
      opcional: true,
    },
    importe: { tipo: "importe", etiqueta: "Importe" },
    cambio: {
      tipo: "tipoDeCambio",
      etiqueta: "Tipo de cambio (pesos por dólar)",
      importe: "importe",
    },
    vencimiento: { tipo: "fecha", etiqueta: "Vencimiento", opcional: true },
    observaciones: { tipo: "textoLargo", etiqueta: "Observaciones" },
    comprobanteId: { tipo: "archivo", etiqueta: "Comprobante" },
  },
  validacion: z
    .object({
      fecha: z.string(),
      concepto: obligatorio("el concepto", 200),
      centroCostoId: z.string("Elegí un centro de costo."),
      servicioId: z.string().nullable(),
      proveedorId: z.string().nullable(),
      numeroComprobante: opcional(40),
      importe: z.object({
        centavos: z
          .bigint()
          .positive("El importe tiene que ser mayor que cero."),
        moneda: z.enum(MONEDAS),
      }),
      cambio: cambioDeDocumento,
      vencimiento: z.string().nullable(),
      observaciones: opcional(1000),
      comprobanteId: z.string().nullable(),
      tipoComprobante: z.string().nullable(),
      puntoVenta: z
        .number()
        .nullable()
        .refine((n) => n === null || esNumeroFiscal(n, 5), "Hasta 5 dígitos."),
      numeroComprobanteFiscal: z
        .number()
        .nullable()
        .refine((n) => n === null || esNumeroFiscal(n, 8), "Hasta 8 dígitos."),
      periodoFiscal: z
        .string()
        .trim()
        .nullable()
        .refine(
          (p) => p === null || esPeriodoFiscal(p),
          "Escribí el mes como aaaa-mm (2026-12).",
        ),
    })
    // Sin período fiscal escrito, el mes de la fecha. Con punto de venta y
    // número, el número como texto es «0002-00001234» (búsqueda, pagos, historial).
    .transform((datos) => ({
      ...datos,
      periodoFiscal: datos.periodoFiscal ?? periodoFiscalDe(datos.fecha),
      numeroComprobante:
        datos.puntoVenta !== null && datos.numeroComprobanteFiscal !== null
          ? `${String(datos.puntoVenta).padStart(4, "0")}-${String(datos.numeroComprobanteFiscal).padStart(8, "0")}`
          : datos.numeroComprobante,
    })),
  soloEnEdicion: ["periodoFiscal", "numeroComprobante"],
  // Con líneas de desglose en el alta (las que leyó el lector o escribió la
  // persona), esas: ya se validó en `rechazosAlGuardar` que cierran con el
  // importe. Sin líneas, una factura A se carga con el IVA al 21 % y se corrige
  // después en el detalle del egreso.
  despuesDeCrear: async ({
    repos,
    actor,
    registro,
    reloj,
    generadorId,
    escrito,
  }) => {
    const { filas } = lineasEscritas(escrito, registro.valor.importe.moneda);
    if (filas.length > 0 || esFacturaA(registro.valor.tipoComprobante)) {
      await reemplazarDesglose(
        repos,
        actor,
        reloj,
        generadorId,
        registro.valor.id,
        filas.length > 0
          ? filas
          : filasDelAtajo("factura_a_21", registro.valor.importe),
      );
    }
  },
  // El documento se nombra por su comprobante, venga de donde venga (pantalla, conector, extracto).
  nombreDelArchivo: async (repos, datos, original) => {
    const proveedor =
      datos.proveedorId === null
        ? null
        : await repos.abm("Proveedor").buscarPorId(datos.proveedorId);
    return nombreDeComprobante(
      { ...datos, proveedor: proveedor?.valor.razonSocial ?? null },
      original,
    );
  },
  unicos: [],
  busqueda: ["concepto", "numeroComprobante"],
  orden: ["fecha", "importe", "concepto"],
  direccionInicial: "desc",
  filtros: ["centroCostoId", "proveedorId", "fecha"],
  // Un comprobante fiscal (factura, tique, nota, liquidación A) sin su archivo.
  filtrosPropios: [
    {
      nombre: "sinComprobante",
      etiqueta: "Comprobante",
      opcion: "Sin comprobante",
      vacias: ["comprobanteId"],
      entre: [{ columna: "tipoComprobante", valores: TIPOS_QUE_PIDEN_ARCHIVO }],
    },
  ],
  rolesQueEscriben: ["administrador", "operador"],
  rutaDeFila: (id) => `/egresos/${id}`,
  historial: [
    "fecha",
    "concepto",
    "importe",
    "vencimiento",
    "numeroComprobante",
    "observaciones",
  ],
  rechazosAlGuardar: async (repos, actual, nuevos, escrito) => ({
    ...(actual === null ? {} : await rechazosPorPagos(repos, actual, nuevos)),
    ...(await rechazosPorServicio(repos, nuevos)),
    ...(actual === null ? rechazosDelDesglose(nuevos.importe, escrito) : {}),
  }),
  listado: [
    "fecha",
    "concepto",
    "centroCostoId",
    "proveedorId",
    "importe",
    {
      etiqueta: "Tipo de cambio",
      de: ({ cambio, importe }) =>
        cambioVisible(cambio, importe.moneda)?.texto ?? "",
    },
    "vencimiento",
  ],
};
