import { posix } from "node:path";
import { inflateRawSync } from "node:zlib";

const MAX_XML = 12 * 1024 * 1024;
export const MAX_FILAS_EXTRACTO = 20_000;
export const MAX_COLUMNAS_EXTRACTO = 200;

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

function atributo(etiqueta: string, nombre: string): string {
  return textoXml(
    new RegExp(`\\s${nombre}=(?:"([^"]*)"|'([^']*)')`)
      .exec(etiqueta)
      ?.slice(1)
      .find((v) => v !== undefined) ?? "",
  );
}

function textosEn(xml: string): string {
  const limpio = xml.replace(/<rPh\b[^>]*>[\s\S]*?<\/rPh>/g, "");
  return [...limpio.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)]
    .map((m) => textoXml(m[1] ?? ""))
    .join("");
}

function primeraHoja(leer: ReturnType<typeof lectorZip>): string | null {
  const libro = leer("xl/workbook.xml") ?? "";
  const primera = /<sheet\b[^>]*>/.exec(libro)?.[0] ?? "";
  const id = atributo(primera, "r:id");
  const relaciones = leer("xl/_rels/workbook.xml.rels") ?? "";
  const relacion = [...relaciones.matchAll(/<Relationship\b[^>]*>/g)].find(
    ([xml]) => atributo(xml, "Id") === id,
  )?.[0];
  if (relacion === undefined) return leer("xl/worksheets/sheet1.xml");
  if (atributo(relacion, "TargetMode") === "External") return null;
  const destino = atributo(relacion, "Target");
  return leer(
    destino.startsWith("/") ? destino.slice(1) : posix.join("xl", destino),
  );
}

function columnaDe(referencia: string): number {
  const letras = /^[A-Z]+/.exec(referencia)?.[0] ?? "";
  return [...letras].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1;
}

export function leerXlsx(
  bytes: Uint8Array,
  decimal: "," | ".",
): string[][] | null {
  try {
    const leer = lectorZip(bytes);
    const hoja = primeraHoja(leer);
    if (hoja === null) return null;
    const compartidas = [
      ...(leer("xl/sharedStrings.xml") ?? "").matchAll(
        /<si\b[^>]*>([\s\S]*?)<\/si>/g,
      ),
    ].map((m) => textosEn(m[1] ?? ""));
    const filas: string[][] = [];
    for (const [, atributos = "", contenido = ""] of hoja.matchAll(
      /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g,
    )) {
      const numero = Number(atributo(atributos, "r")) || filas.length + 1;
      if (
        !Number.isInteger(numero) ||
        numero <= filas.length ||
        numero > MAX_FILAS_EXTRACTO
      )
        return null;
      while (filas.length < numero - 1) filas.push([]);
      const celdas: string[] = [];
      for (const [, detalle = "", cuerpo = ""] of contenido.matchAll(
        /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g,
      )) {
        const referencia = atributo(detalle, "r");
        const i = referencia === "" ? celdas.length : columnaDe(referencia);
        if (i < 0 || i >= MAX_COLUMNAS_EXTRACTO) return null;
        while (celdas.length <= i) celdas.push("");
        const tipo = atributo(detalle, "t");
        const valor = textoXml(/<v>([\s\S]*?)<\/v>/.exec(cuerpo)?.[1] ?? "");
        if (tipo === "inlineStr") celdas[i] = textosEn(cuerpo);
        else if (tipo === "s") celdas[i] = compartidas[Number(valor)] ?? "";
        else if (tipo === "n" || tipo === "")
          celdas[i] = valor.replace(".", decimal);
        else if (tipo === "str" || tipo === "d") celdas[i] = valor;
      }
      filas.push(celdas);
    }
    return filas;
  } catch {
    return null;
  }
}
