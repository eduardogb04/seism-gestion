/**
 * El QR de ARCA (RG 4291, A1): toda factura electrónica lleva un QR con
 * `https://www.arca.gob.ar/fe/qr/?p=<JSON en Base64>`. Se lee **sin IA**: del
 * QR salen exactos el emisor, el tipo, el punto de venta, el número, la fecha,
 * el total, la moneda y el CAE. Acá solo se decodifica y se valida; buscar el
 * QR dentro de la imagen es del navegador, y lo que el navegador manda se
 * vuelve a validar con `leerQrArca` (lo del cliente no se cree).
 *
 * Una URL de otro dominio no es un QR de ARCA: `esQrAjeno` lo dice, para
 * avisar. Nunca se sigue ningún enlace.
 */

import { normalizarCuit } from "../compartido/cuit.ts";

/** Lo que trae el QR de ARCA (versión 1), ya validado. */
export type DatosQr = {
  /** `AAAA-MM-DD`; `null` si el emisor la mandó mal (pasa: Movistar manda `"    -  -  "`). */
  readonly fecha: string | null;
  /** Los 11 dígitos del emisor. */
  readonly cuit: string;
  readonly puntoVenta: number;
  /** Código de ARCA del tipo de comprobante (1 = factura A). */
  readonly tipoCmp: number;
  readonly numero: number;
  /** `null` si vino mal. */
  readonly importeCentavos: bigint | null;
  /** `PES`, `DOL`, etc.; `null` si vino vacía o mal. */
  readonly moneda: string | null;
  /** Cotización en pesos, como texto decimal (`"65"`, `"1184.25"`); `null` si vino mal o en 0. */
  readonly cotizacion: string | null;
  /** Los campos que el emisor mandó mal y se ignoraron (`fecha`, `importe`, `moneda`, `cotización`). */
  readonly camposIgnorados: readonly string[];
  readonly tipoDocRec: number | null;
  /** El documento del receptor, solo dígitos. */
  readonly nroDocRec: string | null;
  readonly tipoCodAut: "E" | "A";
  readonly codAut: string;
};

const ORIGENES = [
  "https://www.arca.gob.ar/fe/qr/",
  "https://arca.gob.ar/fe/qr/",
  "https://www.afip.gob.ar/fe/qr/",
  "https://afip.gob.ar/fe/qr/",
] as const;

/** El valor de `p` de una URL de ARCA, o `null` si no lo es. */
function parametroDeArca(texto: string): string | null {
  const limpio = texto.trim();
  const origen = ORIGENES.find((candidato) =>
    limpio.toLowerCase().startsWith(candidato),
  );
  if (origen === undefined) {
    return null;
  }
  const consulta = limpio.slice(origen.length);
  const coincidencia = /^(?:index\.[a-z]+)?\?(.*)$/i.exec(consulta);
  if (coincidencia === null) {
    return null;
  }
  for (const par of (coincidencia[1] ?? "").split("&")) {
    const igual = par.indexOf("=");
    if (igual > 0 && par.slice(0, igual) === "p") {
      return par.slice(igual + 1);
    }
  }
  return null;
}

/** El texto del QR es una dirección que no es de ARCA (o de ARCA sin el `p`): «QR ajeno». */
export function esQrAjeno(texto: string): boolean {
  return parametroDeArca(texto) === null;
}

/** Base64 estándar o URL-safe, con o sin relleno, a texto UTF-8. `null` si no es Base64. */
function base64ATexto(valor: string): string | null {
  let limpio: string;
  try {
    limpio = decodeURIComponent(valor);
  } catch {
    return null;
  }
  limpio = limpio.replaceAll("-", "+").replaceAll("_", "/").replace(/=+$/, "");
  if (
    limpio === "" ||
    !/^[A-Za-z0-9+/]+$/.test(limpio) ||
    limpio.length % 4 === 1
  ) {
    return null;
  }
  try {
    const binario = atob(limpio.padEnd(Math.ceil(limpio.length / 4) * 4, "="));
    const bytes = Uint8Array.from(binario, (c) => c.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

/** Un entero en `[minimo, maximo]`, escrito como número o como texto de dígitos. */
function entero(valor: unknown, minimo: number, maximo: number): number | null {
  const numero =
    typeof valor === "string" && /^\d{1,16}$/.test(valor)
      ? Number(valor)
      : valor;
  return typeof numero === "number" &&
    Number.isSafeInteger(numero) &&
    numero >= minimo &&
    numero <= maximo
    ? numero
    : null;
}

/** Un número finito no negativo, o un texto que lo escribe con punto. */
function decimal(valor: unknown): number | null {
  const numero =
    typeof valor === "string" && /^\d+(\.\d+)?$/.test(valor)
      ? Number(valor)
      : valor;
  return typeof numero === "number" && Number.isFinite(numero) && numero >= 0
    ? numero
    : null;
}

function fechaValida(valor: unknown): string | null {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    return null;
  }
  const anio = Number(valor.slice(0, 4));
  const mes = Number(valor.slice(5, 7));
  const dia = Number(valor.slice(8, 10));
  const bisiesto = (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0;
  const diasDelMes = [
    31,
    bisiesto ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ][mes - 1];
  return anio >= 2000 &&
    diasDelMes !== undefined &&
    dia >= 1 &&
    dia <= diasDelMes
    ? valor
    : null;
}

/** Dígitos de un valor numérico o de texto (un CUIT o un CAE de 14 dígitos pasan de 2^31 pero no de 2^53). */
function digitos(valor: unknown, largo: number): string | null {
  const texto =
    typeof valor === "number" && Number.isSafeInteger(valor) && valor >= 0
      ? String(valor)
      : typeof valor === "string"
        ? valor
        : null;
  return texto !== null && /^\d+$/.test(texto) && texto.length <= largo
    ? texto.padStart(largo, "0")
    : null;
}

/** Texto decimal de una cotización, sin notación científica. */
function textoDecimal(numero: number): string {
  return numero.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
}

/**
 * Los datos del QR de ARCA, validados tipo por tipo y rango por rango, o
 * `null` si no es un QR de ARCA o le falta lo que identifica al comprobante
 * (emisor, tipo, punto de venta, número y CAE). Hay emisores grandes que
 * arman mal el resto (fecha en blanco, moneda vacía, cotización 0): esos
 * campos vuelven en `null` y se nombran en `camposIgnorados`, en lugar de
 * tirar el QR entero y quedarse solo con la lectura de la imagen.
 */
export function leerQrArca(texto: string): DatosQr | null {
  const parametro = parametroDeArca(texto);
  if (parametro === null) {
    return null;
  }
  const json = base64ATexto(parametro);
  if (json === null) {
    return null;
  }
  let crudo: unknown;
  try {
    crudo = JSON.parse(json);
  } catch {
    return null;
  }
  if (!esObjeto(crudo) || crudo.ver !== 1) {
    return null;
  }
  const fecha = fechaValida(crudo.fecha);
  const cuitTexto = digitos(crudo.cuit, 11);
  const cuit = cuitTexto === null ? null : normalizarCuit(cuitTexto);
  const puntoVenta = entero(crudo.ptoVta, 1, 99999);
  const tipoCmp = entero(crudo.tipoCmp, 1, 999);
  const numero = entero(crudo.nroCmp, 1, 99999999);
  const importe = decimal(crudo.importe);
  const cotizacion = decimal(crudo.ctz);
  const codAut = digitos(crudo.codAut, 14);
  const tipoCodAut = crudo.tipoCodAut;
  if (
    cuit === null ||
    puntoVenta === null ||
    tipoCmp === null ||
    numero === null ||
    codAut === null ||
    (tipoCodAut !== "E" && tipoCodAut !== "A")
  ) {
    return null;
  }
  const importeValido =
    importe !== null && importe <= 9_999_999_999_999.99 ? importe : null;
  const moneda =
    typeof crudo.moneda === "string" && /^[A-Z0-9]{3}$/.test(crudo.moneda)
      ? crudo.moneda
      : null;
  const cotizacionValida =
    cotizacion !== null && cotizacion > 0 && cotizacion < 1e13
      ? cotizacion
      : null;
  const camposIgnorados = [
    ...(fecha === null ? ["fecha"] : []),
    ...(importeValido === null ? ["importe"] : []),
    ...(moneda === null ? ["moneda"] : []),
    ...(cotizacionValida === null ? ["cotización"] : []),
  ];
  const tipoDocRec =
    crudo.tipoDocRec === undefined ? null : entero(crudo.tipoDocRec, 0, 99);
  const nroDocRec =
    crudo.nroDocRec === undefined ? null : digitos(crudo.nroDocRec, 20);
  if (
    (crudo.tipoDocRec !== undefined && tipoDocRec === null) ||
    (crudo.nroDocRec !== undefined && nroDocRec === null)
  ) {
    return null;
  }
  return {
    fecha,
    cuit,
    puntoVenta,
    tipoCmp,
    numero,
    importeCentavos:
      importeValido === null ? null : BigInt(Math.round(importeValido * 100)),
    moneda,
    cotizacion:
      cotizacionValida === null ? null : textoDecimal(cotizacionValida),
    camposIgnorados,
    tipoDocRec,
    nroDocRec: nroDocRec === null ? null : nroDocRec.replace(/^0+(?=\d)/, ""),
    tipoCodAut,
    codAut,
  };
}

/** `true` si `cuit` tiene 11 dígitos y su dígito verificador (módulo 11) cierra. */
export function cuitValido(cuit: string): boolean {
  return normalizarCuit(cuit) !== null;
}

/** El tipo de comprobante de ARCA traducido al de los egresos, y si merece un aviso. */
export type TipoDeArca = {
  /** El valor de `TIPOS_DE_COMPROBANTE_EGRESO`, o `null` si no tiene equivalente. */
  readonly tipo: string | null;
  readonly nombre: string;
  readonly aviso?: string;
};

const TIPOS_DE_ARCA: Readonly<Record<number, TipoDeArca>> = {
  1: { tipo: "factura_a", nombre: "Factura A" },
  2: { tipo: "nd_a", nombre: "Nota de débito A" },
  3: { tipo: "nc_a", nombre: "Nota de crédito A" },
  6: { tipo: "factura_b", nombre: "Factura B" },
  7: { tipo: "nd_b", nombre: "Nota de débito B" },
  8: { tipo: "nc_b", nombre: "Nota de crédito B" },
  11: { tipo: "factura_c", nombre: "Factura C" },
  12: { tipo: "nd_c", nombre: "Nota de débito C" },
  13: { tipo: "nc_c", nombre: "Nota de crédito C" },
  51: {
    tipo: "factura_a",
    nombre: "Factura M",
    aviso:
      "Es una factura M: se carga como A, pero el régimen de retención del receptor hay que revisarlo.",
  },
  52: { tipo: "nd_a", nombre: "Nota de débito M" },
  53: { tipo: "nc_a", nombre: "Nota de crédito M" },
  81: { tipo: "tique_factura_a", nombre: "Tique factura A" },
  82: { tipo: "factura_b", nombre: "Tique factura B" },
  83: { tipo: "ticket", nombre: "Tique" },
  201: {
    tipo: "factura_a",
    nombre: "Factura de crédito electrónica A",
    aviso:
      "Es una factura de crédito electrónica MiPyME: hay que aceptarla o rechazarla en ARCA.",
  },
  206: {
    tipo: "factura_b",
    nombre: "Factura de crédito electrónica B",
    aviso:
      "Es una factura de crédito electrónica MiPyME: hay que aceptarla o rechazarla en ARCA.",
  },
  211: {
    tipo: "factura_c",
    nombre: "Factura de crédito electrónica C",
    aviso:
      "Es una factura de crédito electrónica MiPyME: hay que aceptarla o rechazarla en ARCA.",
  },
};

export function tipoDeArca(codigo: number): TipoDeArca {
  return TIPOS_DE_ARCA[codigo] ?? { tipo: null, nombre: `Tipo ${codigo}` };
}

/** La moneda del QR a la del sistema (`PES` → `ARS`, `DOL` → `USD`); `null` si no es una de las dos. */
export function monedaDeArca(codigo: string): "ARS" | "USD" | null {
  if (codigo === "PES") {
    return "ARS";
  }
  return codigo === "DOL" ? "USD" : null;
}
