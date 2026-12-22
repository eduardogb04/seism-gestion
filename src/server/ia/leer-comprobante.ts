/**
 * Leer un comprobante o un certificado de retención desde foto o PDF (A1). La
 * acción de la app le pasa la sesión y lo que mandó el navegador (imágenes y,
 * si lo encontró, el texto del QR); acá se valida todo de nuevo, se llama a
 * `interpretar` (tope, registro de uso, Zod), se cruza con el QR y las reglas
 * de plata y se devuelve **solo lo que la pantalla va a mostrar**. Nada de lo
 * que sale de acá se guarda: la persona revisa y guarda con el botón de
 * siempre.
 *
 * Lo que el navegador manda no se cree: las imágenes se revisan por sus
 * primeros bytes y el QR se vuelve a decodificar y validar.
 */
import { EGRESOS } from "../../casos-uso/abm/egresos.ts";
import {
  ESQUEMA_JSON_COMPROBANTE,
  ESQUEMA_JSON_RETENCION,
  esquemaLecturaComprobante,
  esquemaLecturaRetencion,
  INSTRUCCIONES_COMPROBANTE,
  INSTRUCCIONES_RETENCION,
  lecturaDeComprobante,
  lecturaDeRetencion,
  PEDIDO_COMPROBANTE,
  PEDIDO_RETENCION,
  PERFIL_COMPROBANTE,
  PERFIL_RETENCION,
  VERSION_PROMPT_COMPROBANTE,
  VERSION_PROMPT_RETENCION,
} from "../../casos-uso/ia/lectura-comprobante.ts";
import { PERFIL_COTIZACION } from "../../casos-uso/ia/lectura-cotizacion.ts";
import {
  codigoDeError,
  pantallaDeCodigo,
} from "../../casos-uso/sesion/errores.ts";
import {
  formatearCuit,
  normalizarCuit,
} from "../../dominio/compartido/cuit.ts";
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import { formatearUsd } from "../../dominio/compartido/micro-usd.ts";
import { TIPOS_DE_COMPROBANTE_EGRESO } from "../../dominio/egresos/desglose.ts";
import {
  esFacturaDelExterior,
  nombreDePais,
} from "../../dominio/egresos/exterior.ts";
import {
  avisosDeRetencion,
  cruzarComprobante,
  cuitConocidoParecido,
} from "../../dominio/ia/cruce-comprobante.ts";
import { leerQrArca } from "../../dominio/ia/qr-arca.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import type { AdjuntoIa } from "../../puertos/ia.ts";

/** Lo que se acepta de una lectura: hasta cuatro páginas de hasta 10 MB. */
export const MAXIMO_IMAGENES = 4;
const TOPE_BYTES = 10 * 1024 * 1024;
export const LECTURAS_POR_HORA = 20;
const LARGO_MAXIMO_QR = 2000;

export type ImagenRecibida = {
  readonly bytes: Uint8Array;
};

type Sesion = {
  readonly usuarioId: string;
  readonly rol: string;
};

export type DesgloseLeido = {
  readonly concepto: string;
  readonly jurisdiccion: string;
  readonly importe: string;
};

export type LecturaDeEgreso = {
  readonly ok: true;
  /** Lo que se escribe en el formulario, por nombre de campo. */
  readonly campos: Readonly<Record<string, string>>;
  readonly desglose: readonly DesgloseLeido[];
  readonly paisSugerido: string | null;
  readonly proveedor: {
    readonly id: string | null;
    readonly razonSocial: string | null;
    readonly cuit: string | null;
    /** La que sugiere la letra del comprobante (A/B: inscripto; C: monotributo), para el alta. */
    readonly condicionIva: string | null;
  } | null;
  readonly avisos: readonly string[];
  /** Lo que ya quedó resuelto solo (el QR corrigió la lectura): informativo. */
  readonly notas: readonly string[];
  /** Nombres de campos del formulario que hay que mirar con cuidado. */
  readonly dudosos: readonly string[];
  readonly conQr: boolean;
  readonly costoUsd: string;
};

export type LecturaDeRetencion = {
  readonly ok: true;
  readonly campos: Readonly<Record<string, string>>;
  readonly avisos: readonly string[];
  readonly dudosos: readonly string[];
  readonly costoUsd: string;
};

export type Rechazo = { readonly ok: false; readonly mensaje: string };

/** El tipo de imagen por sus primeros bytes; `null` si no es una imagen que se acepte. */
function mimeDe(bytes: Uint8Array): AdjuntoIa["mime"] | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "image/png";
  }
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

/** Las imágenes recibidas revisadas por sus bytes (hasta `maximo` páginas), o el mensaje de por qué no. */
export function adjuntosDe(
  imagenes: readonly ImagenRecibida[],
  maximo: number = MAXIMO_IMAGENES,
): readonly AdjuntoIa[] | string {
  if (imagenes.length === 0) {
    return "No llegó ninguna imagen para leer.";
  }
  if (imagenes.length > maximo) {
    return `Se leen hasta ${maximo} páginas por vez.`;
  }
  const adjuntos: AdjuntoIa[] = [];
  for (const { bytes } of imagenes) {
    if (bytes.length > TOPE_BYTES) {
      return "El archivo es demasiado grande para leerlo (máximo 10 MB).";
    }
    const mime = mimeDe(bytes);
    if (mime === null) {
      return "El archivo no es una imagen que se pueda leer (JPG, PNG o WebP).";
    }
    adjuntos.push({ mime, base64: Buffer.from(bytes).toString("base64") });
  }
  return adjuntos;
}

/** Cuántas lecturas hizo esta persona en la última hora (para el límite). */
async function lecturasDeLaHora(usuarioId: string): Promise<number> {
  return armado().prisma.usoIa.count({
    where: {
      pedidoPor: usuarioId,
      perfil: { in: [PERFIL_COMPROBANTE, PERFIL_RETENCION, PERFIL_COTIZACION] },
      en: { gte: new Date(Date.now() - 60 * 60 * 1000) },
    },
  });
}

/** El CUIT del proveedor cargado al que se parece uno mal copiado, si hay uno solo. */
async function proveedorParecido(cuitLeido: string): Promise<string | null> {
  if (normalizarCuit(cuitLeido) !== null) {
    return null;
  }
  const proveedores = await armado().prisma.proveedor.findMany({
    where: { eliminadoEn: null, cuit: { not: null } },
    select: { cuit: true },
  });
  return cuitConocidoParecido(
    cuitLeido,
    proveedores.flatMap(({ cuit }) => (cuit === null ? [] : [cuit])),
  );
}

async function configuracion(clave: string): Promise<string | null> {
  const fila = await armado().prisma.configuracion.findUnique({
    where: { clave },
  });
  return fila?.valor ?? null;
}

/** Un mensaje para la persona a partir de un error del catálogo; lo inesperado sigue de largo. */
export function rechazoDe(error: unknown): Rechazo {
  const codigo = codigoDeError(error);
  if (codigo === null) {
    throw error;
  }
  const { codigo: cod, mensaje, queHacer } = pantallaDeCodigo(codigo);
  return { ok: false, mensaje: `${mensaje} ${queHacer} (${cod})` };
}

/** Controles previos comunes: la IA está activa y la persona no pasó su límite. */
export async function previos(sesion: Sesion): Promise<Rechazo | null> {
  if (!armado().ia.disponible) {
    return {
      ok: false,
      mensaje: "La lectura con IA no está activada en este entorno.",
    };
  }
  if ((await lecturasDeLaHora(sesion.usuarioId)) >= LECTURAS_POR_HORA) {
    return rechazoDe(
      nuevoError(catalogo.IA_0004, { limite: LECTURAS_POR_HORA }),
    );
  }
  return null;
}

/** Importe para escribir en un formulario: coma decimal y sin miles (`12345,60`). */
export function paraFormulario(centavos: bigint): string {
  const absoluto = centavos < 0n ? -centavos : centavos;
  const decimales = String(absoluto % 100n).padStart(2, "0");
  return `${centavos < 0n ? "-" : ""}${absoluto / 100n},${decimales}`;
}

export async function leerComprobanteDeEgreso(entrada: {
  readonly sesion: Sesion;
  readonly imagenes: readonly ImagenRecibida[];
  readonly textoQr: string | null;
  /** Si se lee desde el detalle de un egreso: para avisar si el total no es el suyo. */
  readonly egresoId: string | null;
}): Promise<LecturaDeEgreso | Rechazo> {
  const { sesion } = entrada;
  if (!EGRESOS.rolesQueEscriben.some((rol) => rol === sesion.rol)) {
    return rechazoDe(nuevoError(catalogo.AUT_0003, { motivo: "lectura" }));
  }
  const adjuntos = adjuntosDe(entrada.imagenes);
  if (typeof adjuntos === "string") {
    return { ok: false, mensaje: adjuntos };
  }
  try {
    const impedido = await previos(sesion);
    if (impedido !== null) {
      return impedido;
    }
    // El QR del navegador se vuelve a validar: lo que no pasa, se descarta.
    const textoQr = entrada.textoQr?.slice(0, LARGO_MAXIMO_QR) ?? "";
    const qr = textoQr === "" ? null : leerQrArca(textoQr);
    const qrAjeno = textoQr !== "" && qr === null;
    const lectura = await armado().ia.interpretar({
      perfil: PERFIL_COMPROBANTE,
      entrada: PEDIDO_COMPROBANTE,
      instrucciones: INSTRUCCIONES_COMPROBANTE,
      adjuntos,
      versionPrompt: VERSION_PROMPT_COMPROBANTE,
      esquemaJson: ESQUEMA_JSON_COMPROBANTE,
      esquemaSalida: esquemaLecturaComprobante,
      pedidoPor: sesion.usuarioId,
    });
    const cuitPropio = normalizarCuit(
      (await configuracion("empresa.cuit")) ?? "",
    );
    const leida = lecturaDeComprobante(lectura.propuesta);
    // Sin QR, un CUIT mal copiado se corrige con los proveedores ya cargados.
    const corregido =
      qr === null && leida.emisorCuit !== null
        ? await proveedorParecido(leida.emisorCuit)
        : null;
    const cruzado = cruzarComprobante({
      lectura: corregido === null ? leida : { ...leida, emisorCuit: corregido },
      qr,
      qrAjeno,
      cuitPropio,
    });
    const avisos = [...cruzado.avisos];
    const campos: Record<string, string> = {};
    if (cruzado.tipo !== null) {
      campos.tipoComprobante = cruzado.tipo;
    }
    if (cruzado.puntoVenta !== null) {
      campos.puntoVenta = String(cruzado.puntoVenta);
    }
    if (cruzado.numero !== null) {
      campos.numeroComprobanteFiscal = String(cruzado.numero);
    }
    if (cruzado.fecha !== null) {
      campos.fecha = cruzado.fecha;
    }
    if (cruzado.vencimiento !== null) {
      campos.vencimiento = cruzado.vencimiento;
    }
    if (cruzado.totalCentavos !== null) {
      campos.importe = paraFormulario(cruzado.totalCentavos);
    }
    if (cruzado.moneda !== null) {
      campos.importeMoneda = cruzado.moneda;
    }
    if (cruzado.moneda === "USD" && cruzado.tipoCambio !== null) {
      campos.cambio = cruzado.tipoCambio.replace(".", ",");
    }

    let proveedor: LecturaDeEgreso["proveedor"] = null;
    if (cruzado.emisorCuit !== null || cruzado.emisorRazonSocial !== null) {
      const cuit =
        cruzado.emisorCuit === null ? null : normalizarCuit(cruzado.emisorCuit);
      const existente =
        cuit === null
          ? null
          : await armado().prisma.proveedor.findFirst({
              where: {
                cuit: { in: [cuit, formatearCuit(cuit)] },
                eliminadoEn: null,
              },
              select: { id: true, razonSocial: true },
            });
      proveedor = {
        id: existente?.id ?? null,
        razonSocial: existente?.razonSocial ?? cruzado.emisorRazonSocial,
        cuit: cuit === null ? cruzado.emisorCuit : formatearCuit(cuit),
        condicionIva:
          cruzado.tipo === null
            ? null
            : /_c$/.test(cruzado.tipo)
              ? "monotributo"
              : /_(a|b)$/.test(cruzado.tipo)
                ? "responsable_inscripto"
                : null,
      };
      if (existente !== null) {
        campos.proveedorId = existente.id;
      } else {
        const nombre =
          cruzado.emisorRazonSocial === null
            ? "El proveedor"
            : `El proveedor «${cruzado.emisorRazonSocial}»`;
        const identificacion = esFacturaDelExterior(cruzado.tipo)
          ? ""
          : ` (CUIT ${cuit === null ? (cruzado.emisorCuit ?? "sin leer") : formatearCuit(cuit)})`;
        avisos.push(
          `${nombre}${identificacion} no está cargado: creálo con «Crear proveedor» (ya viene completo) y queda elegido.`,
        );
      }
    }
    if (campos.concepto === undefined && cruzado.tipo !== null) {
      const etiqueta = TIPOS_DE_COMPROBANTE_EGRESO.find(
        ({ valor }) => valor === cruzado.tipo,
      )?.etiqueta;
      campos.concepto = [
        etiqueta ?? "Comprobante",
        cruzado.puntoVenta !== null && cruzado.numero !== null
          ? `${String(cruzado.puntoVenta).padStart(4, "0")}-${String(cruzado.numero).padStart(8, "0")}`
          : undefined,
        proveedor?.razonSocial,
      ]
        .filter((t): t is string => t !== undefined && t !== null && t !== "")
        .join(" · ");
    }

    if (entrada.egresoId !== null && cruzado.totalCentavos !== null) {
      const egreso = await armado().prisma.egreso.findUnique({
        where: { id: entrada.egresoId },
        select: { importeCentavos: true, importeMoneda: true },
      });
      if (
        egreso !== null &&
        (egreso.importeCentavos !== cruzado.totalCentavos ||
          egreso.importeMoneda !== cruzado.moneda)
      ) {
        avisos.push(
          `El total leído (${cruzado.moneda ?? ""} ${paraFormulario(cruzado.totalCentavos)}) no es el importe de este egreso (${egreso.importeMoneda} ${paraFormulario(egreso.importeCentavos)}). El desglose tiene que sumar el importe del egreso.`,
        );
      }
    }

    const dudosos = cruzado.dudosos.flatMap((campo) =>
      campo === "tipo"
        ? ["tipoComprobante"]
        : campo === "numero"
          ? ["puntoVenta", "numeroComprobanteFiscal"]
          : campo === "fecha"
            ? ["fecha"]
            : campo === "proveedor"
              ? ["proveedorId"]
              : campo === "total"
                ? ["importe"]
                : [],
    );
    return {
      ok: true,
      campos,
      paisSugerido: cruzado.pais === null ? null : nombreDePais(cruzado.pais),
      desglose: cruzado.desglose.map(
        ({ concepto, jurisdiccion, centavos }) => ({
          concepto,
          jurisdiccion: jurisdiccion ?? "",
          importe: paraFormulario(centavos),
        }),
      ),
      proveedor,
      avisos,
      notas: [
        ...cruzado.notas,
        ...(corregido === null
          ? []
          : [
              "El CUIT se leía con un dígito mal: se tomó el del proveedor que ya tenés cargado.",
            ]),
      ],
      dudosos: [
        ...dudosos,
        ...(cruzado.dudosos.includes("desglose") ? ["desglose"] : []),
      ],
      conQr: cruzado.conQr,
      costoUsd: formatearUsd(lectura.costoUsd),
    };
  } catch (error) {
    return rechazoDe(error);
  }
}

export async function leerCertificadoDeRetencion(entrada: {
  readonly sesion: Sesion;
  readonly imagenes: readonly ImagenRecibida[];
  /** La factura que se cobra: de ella salen el CUIT del cliente y el neto. */
  readonly facturaId: string;
}): Promise<LecturaDeRetencion | Rechazo> {
  const { sesion } = entrada;
  if (!EGRESOS.rolesQueEscriben.some((rol) => rol === sesion.rol)) {
    return rechazoDe(nuevoError(catalogo.AUT_0003, { motivo: "lectura" }));
  }
  const adjuntos = adjuntosDe(entrada.imagenes);
  if (typeof adjuntos === "string") {
    return { ok: false, mensaje: adjuntos };
  }
  try {
    const impedido = await previos(sesion);
    if (impedido !== null) {
      return impedido;
    }
    const factura = await armado().prisma.factura.findUnique({
      where: { id: entrada.facturaId },
      select: {
        importeCentavos: true,
        alicuotaIva: true,
        servicio: { select: { cliente: { select: { cuit: true } } } },
      },
    });
    const lectura = await armado().ia.interpretar({
      perfil: PERFIL_RETENCION,
      entrada: PEDIDO_RETENCION,
      instrucciones: INSTRUCCIONES_RETENCION,
      adjuntos,
      versionPrompt: VERSION_PROMPT_RETENCION,
      esquemaJson: ESQUEMA_JSON_RETENCION,
      esquemaSalida: esquemaLecturaRetencion,
      pedidoPor: sesion.usuarioId,
    });
    const leida = lecturaDeRetencion(lectura.propuesta);
    const neto =
      factura === null
        ? null
        : (factura.importeCentavos * 100n +
            BigInt(factura.alicuotaIva + 100) / 2n) /
          BigInt(100 + factura.alicuotaIva);
    const avisos = [
      ...avisosDeRetencion({
        lectura: leida,
        cuitDelCliente:
          factura === null
            ? null
            : normalizarCuit(factura.servicio.cliente.cuit),
        netoDeLaFacturaCentavos: neto,
        cuitPropio: normalizarCuit((await configuracion("empresa.cuit")) ?? ""),
      }),
    ];
    const campos: Record<string, string> = {};
    if (leida.tipo !== null) {
      campos.tipo = leida.tipo;
    }
    if (leida.jurisdiccion !== null) {
      campos.jurisdiccion = leida.jurisdiccion;
    }
    if (leida.numeroCertificado !== null) {
      campos.certificado = leida.numeroCertificado;
    }
    if (leida.importeCentavos !== null) {
      campos.importe = paraFormulario(leida.importeCentavos);
    }
    const dudosos = [
      ["tipo", "tipo"],
      ["numero", "certificado"],
      ["importe", "importe"],
    ].flatMap(([origen, campo]) =>
      leida.confianza[origen ?? ""] === "baja" ||
      campos[campo ?? ""] === undefined
        ? [campo ?? ""]
        : [],
    );
    return {
      ok: true,
      campos,
      avisos,
      dudosos,
      costoUsd: formatearUsd(lectura.costoUsd),
    };
  } catch (error) {
    return rechazoDe(error);
  }
}
