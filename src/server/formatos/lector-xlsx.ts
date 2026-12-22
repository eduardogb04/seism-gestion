import { posix } from "node:path";
import { inflateRawSync } from "node:zlib";

const MAX_XML = 12 * 1024 * 1024;
export const MAX_FILAS_EXTRACTO = 20_000;
export const MAX_COLUMNAS_EXTRACTO = 200;
const MAX_TEXTOS_COMPARTIDOS = 500_000;
// Suma de lo que devuelven las celdas: un texto compartido cuenta cada vez que se usa,
// porque quien lee las filas lo vuelve a recorrer.
const MAX_TEXTO_EXTRACTO = 32 * 1024 * 1024;
const MAX_RUTA = 1024;

function lectorZip(bytes: Uint8Array) {
  const zip = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pie = zip.length - 22;
  while (pie >= Math.max(0, zip.length - 65_557)) {
    if (
      zip.readUInt32LE(pie) === 0x06054b50 &&
      pie + 22 + zip.readUInt16LE(pie + 20) === zip.length
    )
      break;
    pie--;
  }
  if (pie < Math.max(0, zip.length - 65_557)) throw new Error("ZIP inválido");
  const cantidad = zip.readUInt16LE(pie + 10);
  const entradas = new Map<
    string,
    { metodo: number; posicion: number; comprimido: number; largo: number }
  >();
  let centro = zip.readUInt32LE(pie + 16);
  for (let i = 0; i < cantidad; i++) {
    if (centro + 46 > pie || zip.readUInt32LE(centro) !== 0x02014b50)
      throw new Error("Directorio ZIP inválido");
    const nombre = zip.readUInt16LE(centro + 28);
    const extra = zip.readUInt16LE(centro + 30);
    const comentario = zip.readUInt16LE(centro + 32);
    const ruta = zip.toString("utf8", centro + 46, centro + 46 + nombre);
    entradas.set(ruta, {
      metodo: zip.readUInt16LE(centro + 10),
      posicion: zip.readUInt32LE(centro + 42),
      comprimido: zip.readUInt32LE(centro + 20),
      largo: zip.readUInt32LE(centro + 24),
    });
    centro += 46 + nombre + extra + comentario;
  }
  return (ruta: string) => {
    const entrada = entradas.get(ruta);
    if (entrada === undefined) return null;
    const { posicion, comprimido, largo, metodo } = entrada;
    if (
      largo > MAX_XML ||
      posicion + 30 > pie ||
      zip.readUInt32LE(posicion) !== 0x04034b50 ||
      (metodo !== 0 && metodo !== 8)
    )
      throw new Error("Entrada ZIP inválida");
    const inicio =
      posicion +
      30 +
      zip.readUInt16LE(posicion + 26) +
      zip.readUInt16LE(posicion + 28);
    if (inicio + comprimido > pie || comprimido > MAX_XML)
      throw new Error("Entrada ZIP truncada");
    const datos = zip.subarray(inicio, inicio + comprimido);
    const xml =
      metodo === 0
        ? datos
        : inflateRawSync(datos, { maxOutputLength: MAX_XML });
    if (xml.length !== largo) throw new Error("Tamaño ZIP inválido");
    return xml.toString("utf8");
  };
}

function textoXml(texto: string): string {
  const entidades: Readonly<Record<string, string>> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
  };
  return texto.replace(
    /&(amp|lt|gt|quot|apos|#x[0-9a-f]+|#\d+);/gi,
    (entidad, clave: string) => {
      if (!clave.startsWith("#")) return entidades[clave] ?? entidad;
      const hexadecimal = clave[1]?.toLowerCase() === "x";
      const codigo = Number.parseInt(
        clave.slice(hexadecimal ? 2 : 1),
        hexadecimal ? 16 : 10,
      );
      return codigo <= 0x10ffff ? String.fromCodePoint(codigo) : entidad;
    },
  );
}

/*
 * El XML se recorre siempre hacia adelante: ningún tramo se vuelve a buscar, así el
 * tiempo crece en proporción al tamaño, también con archivos rotos.
 */

interface Etiqueta {
  readonly nombre: string;
  /** La etiqueta entera, de `<` a `>`. */
  readonly texto: string;
  readonly cierre: boolean;
  /** Se cierra sola: `<c/>`. */
  readonly vacia: boolean;
  readonly inicio: number;
  readonly fin: number;
}

/** Dónde termina un comentario, un CDATA o un valor entre comillas. */
function despuesDe(xml: string, cierre: string, desde: number): number {
  const i = xml.indexOf(cierre, desde);
  if (i < 0) throw new Error("XML sin cerrar");
  return i + cierre.length;
}

function* etiquetas(xml: string): Generator<Etiqueta> {
  const nombre = /[^\s/<>"']*/y;
  const corte = /[<>"']/g;
  let inicio = xml.indexOf("<");
  while (inicio >= 0) {
    if (xml.startsWith("<!--", inicio)) {
      inicio = xml.indexOf("<", despuesDe(xml, "-->", inicio + 4));
      continue;
    }
    if (xml.startsWith("<![CDATA[", inicio)) {
      inicio = xml.indexOf("<", despuesDe(xml, "]]>", inicio + 9));
      continue;
    }
    const cierre = xml[inicio + 1] === "/";
    nombre.lastIndex = inicio + (cierre ? 2 : 1);
    const leido = nombre.exec(xml)?.[0] ?? "";
    // Un `<` suelto es texto, no el comienzo de una etiqueta.
    if (leido === "") {
      inicio = xml.indexOf("<", inicio + 1);
      continue;
    }
    corte.lastIndex = nombre.lastIndex;
    let marca = corte.exec(xml);
    while (marca !== null && (marca[0] === '"' || marca[0] === "'")) {
      corte.lastIndex = despuesDe(xml, marca[0], marca.index + 1);
      marca = corte.exec(xml);
    }
    if (marca === null) throw new Error("XML sin cerrar");
    // Otro `<` antes del `>`: el anterior era texto.
    if (marca[0] === "<") {
      inicio = marca.index;
      continue;
    }
    const fin = marca.index + 1;
    yield {
      nombre: leido,
      texto: xml.slice(inicio, fin),
      cierre,
      vacia: xml[fin - 2] === "/",
      inicio,
      fin,
    };
    inicio = xml.indexOf("<", fin);
  }
}

/** Cada elemento con ese nombre, hasta su primer cierre; si falta el cierre, falla. */
function* elementos(
  xml: string,
  nombre: string,
): Generator<{ apertura: string; contenido: string }> {
  let abierta: Etiqueta | null = null;
  for (const etiqueta of etiquetas(xml)) {
    if (etiqueta.nombre !== nombre) continue;
    if (abierta === null) {
      if (etiqueta.cierre) continue;
      if (etiqueta.vacia) yield { apertura: etiqueta.texto, contenido: "" };
      else abierta = etiqueta;
    } else if (etiqueta.cierre) {
      yield {
        apertura: abierta.texto,
        contenido: xml.slice(abierta.fin, etiqueta.inicio),
      };
      abierta = null;
    }
  }
  if (abierta !== null) throw new Error("XML sin cerrar");
}

/** El valor de un atributo de una etiqueta de apertura, o vacío si no está. */
function atributo(etiqueta: string, buscado: string): string {
  // Cada coincidencia consume el nombre y, si lo hay, el valor entre comillas.
  const par = /(\s?)([^\s=/<>"']+)(?:=(?:"([^"]*)"|'([^']*)'))?/g;
  for (const [, espacio, nombre, dobles, simples] of etiqueta.matchAll(par)) {
    const valor = dobles ?? simples;
    if (nombre === buscado && espacio !== "" && valor !== undefined)
      return textoXml(valor);
  }
  return "";
}

/** El texto de un `<si>` o `<is>`: sus `<t>`, sin la fonética (`<rPh>`). */
function textosEn(xml: string): string {
  const partes: string[] = [];
  let fonetica = false;
  let desde: number | null = null;
  for (const etiqueta of etiquetas(xml)) {
    const { nombre, cierre, vacia } = etiqueta;
    if (fonetica) {
      fonetica = !(cierre && nombre === "rPh");
    } else if (desde !== null) {
      if (cierre && nombre === "t") {
        partes.push(textoXml(xml.slice(desde, etiqueta.inicio)));
        desde = null;
      }
    } else if (!cierre && !vacia) {
      if (nombre === "rPh") fonetica = true;
      else if (nombre === "t") desde = etiqueta.fin;
    }
  }
  if (fonetica || desde !== null) throw new Error("XML sin cerrar");
  return partes.join("");
}

/** La primera etiqueta de apertura con ese nombre que cumpla la condición. */
function apertura(
  xml: string,
  nombre: string,
  sirve: (texto: string) => boolean = () => true,
): string | null {
  for (const e of etiquetas(xml))
    if (!e.cierre && e.nombre === nombre && sirve(e.texto)) return e.texto;
  return null;
}

function primeraHoja(leer: ReturnType<typeof lectorZip>): string | null {
  const libro = leer("xl/workbook.xml") ?? "";
  const id = atributo(apertura(libro, "sheet") ?? "", "r:id");
  const relacion = apertura(
    leer("xl/_rels/workbook.xml.rels") ?? "",
    "Relationship",
    (texto) => atributo(texto, "Id") === id,
  );
  if (relacion === null) return leer("xl/worksheets/sheet1.xml");
  if (atributo(relacion, "TargetMode") === "External") return null;
  const destino = atributo(relacion, "Target");
  if (destino.length > MAX_RUTA) return null;
  return leer(
    destino.startsWith("/") ? destino.slice(1) : posix.join("xl", destino),
  );
}

function columnaDe(referencia: string): number {
  let columna = 0;
  for (let i = 0; i < referencia.length; i++) {
    const letra = referencia.charCodeAt(i) - 64;
    if (letra < 1 || letra > 26 || columna > MAX_COLUMNAS_EXTRACTO) break;
    columna = columna * 26 + letra;
  }
  return columna - 1;
}

function textosCompartidos(xml: string): string[] {
  const textos: string[] = [];
  for (const { contenido } of elementos(xml, "si")) {
    if (textos.length === MAX_TEXTOS_COMPARTIDOS)
      throw new Error("Demasiados textos compartidos");
    textos.push(textosEn(contenido));
  }
  return textos;
}

/** El primer `<v>` de la celda. */
function valorDe(celda: string): string {
  let valor: string | null = null;
  // Se recorren todos para que un `<v>` sin cerrar no pase por celda vacía.
  for (const v of elementos(celda, "v"))
    if (v.apertura === "<v>") valor ??= v.contenido;
  return textoXml(valor ?? "");
}

export function leerXlsx(
  bytes: Uint8Array,
  decimal: "," | ".",
): string[][] | null {
  try {
    const leer = lectorZip(bytes);
    const hoja = primeraHoja(leer);
    if (hoja === null) return null;
    const compartidas = textosCompartidos(leer("xl/sharedStrings.xml") ?? "");
    const filas: string[][] = [];
    let largo = 0;
    for (const { apertura: fila, contenido } of elementos(hoja, "row")) {
      const numero = Number(atributo(fila, "r")) || filas.length + 1;
      if (
        !Number.isInteger(numero) ||
        numero <= filas.length ||
        numero > MAX_FILAS_EXTRACTO
      )
        return null;
      while (filas.length < numero - 1) filas.push([]);
      const celdas: string[] = [];
      for (const { apertura: detalle, contenido: cuerpo } of elementos(
        contenido,
        "c",
      )) {
        const referencia = atributo(detalle, "r");
        const i = referencia === "" ? celdas.length : columnaDe(referencia);
        if (i < 0 || i >= MAX_COLUMNAS_EXTRACTO) return null;
        while (celdas.length <= i) celdas.push("");
        const tipo = atributo(detalle, "t");
        const valor = valorDe(cuerpo);
        if (tipo === "inlineStr") celdas[i] = textosEn(cuerpo);
        else if (tipo === "s") celdas[i] = compartidas[Number(valor)] ?? "";
        else if (tipo === "n" || tipo === "")
          celdas[i] = valor.replace(".", decimal);
        else if (tipo === "str" || tipo === "d") celdas[i] = valor;
        largo += celdas[i]?.length ?? 0;
        if (largo > MAX_TEXTO_EXTRACTO) return null;
      }
      filas.push(celdas);
    }
    return filas;
  } catch {
    return null;
  }
}
