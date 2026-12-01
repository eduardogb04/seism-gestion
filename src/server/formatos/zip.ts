/**
 * Un ZIP mínimo en memoria (formato PKWARE básico, UTF-8, deflate): lo que
 * necesitan los exportes del contador sin sumar una dependencia.
 */

import { crc32, deflateRawSync } from "node:zlib";

export interface ArchivoParaZip {
  /** Ruta dentro del ZIP, con `/` (las carpetas se arman solas). */
  readonly ruta: string;
  readonly bytes: Uint8Array;
}

const u16 = (n: number) => {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n);
  return b;
};
const u32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n >>> 0);
  return b;
};

/** Sin barras iniciales ni `..`: un ZIP no puede salirse de su carpeta. */
export function rutaSegura(ruta: string): string {
  return (
    ruta
      .split("/")
      // biome-ignore lint/suspicious/noControlCharactersInRegex: los caracteres de control no van en nombres de archivo
      .map((parte) => parte.replace(/[\\:*?"<>|\x00-\x1f]/g, "_").trim())
      .filter((parte) => parte !== "" && parte !== "." && parte !== "..")
      .join("/")
  );
}

export function crearZip(archivos: readonly ArchivoParaZip[]): Buffer {
  const partes: Buffer[] = [];
  const central: Buffer[] = [];
  let desplazamiento = 0;
  // 1/1/2026 00:00: las fechas no importan y así el ZIP sale siempre igual.
  const hora = 0;
  const fecha = ((2026 - 1980) << 9) | (1 << 5) | 1;
  for (const archivo of archivos) {
    const nombre = Buffer.from(rutaSegura(archivo.ruta), "utf8");
    const datos = Buffer.from(archivo.bytes);
    const comprimido = deflateRawSync(datos);
    const suma = crc32(datos);
    const encabezado = Buffer.concat([
      u32(0x04034b50),
      u16(20),
      u16(0x0800),
      u16(8),
      u16(hora),
      u16(fecha),
      u32(suma),
      u32(comprimido.length),
      u32(datos.length),
      u16(nombre.length),
      u16(0),
      nombre,
    ]);
    partes.push(encabezado, comprimido);
    central.push(
      Buffer.concat([
        u32(0x02014b50),
        u16(20),
        u16(20),
        u16(0x0800),
        u16(8),
        u16(hora),
        u16(fecha),
        u32(suma),
        u32(comprimido.length),
        u32(datos.length),
        u16(nombre.length),
        u16(0),
        u16(0),
        u16(0),
        u16(0),
        u32(0),
        u32(desplazamiento),
        nombre,
      ]),
    );
    desplazamiento += encabezado.length + comprimido.length;
  }
  const directorio = Buffer.concat(central);
  return Buffer.concat([
    ...partes,
    directorio,
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(archivos.length),
    u16(archivos.length),
    u32(directorio.length),
    u32(desplazamiento),
    u16(0),
  ]);
}
