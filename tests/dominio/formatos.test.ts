import { crc32, inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { crearXlsx } from "../../src/server/formatos/xlsx.ts";
import { crearZip } from "../../src/server/formatos/zip.ts";

/** Lee el directorio central de un ZIP y devuelve nombre → contenido. */
function leerZip(zip: Buffer): Map<string, Buffer> {
  const fin = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const cantidad = zip.readUInt16LE(fin + 10);
  let posicion = zip.readUInt32LE(fin + 16);
  const salida = new Map<string, Buffer>();
  for (let i = 0; i < cantidad; i++) {
    const comprimido = zip.readUInt32LE(posicion + 20);
    const largoNombre = zip.readUInt16LE(posicion + 28);
    const desplazamiento = zip.readUInt32LE(posicion + 42);
    const nombre = zip
      .subarray(posicion + 46, posicion + 46 + largoNombre)
      .toString("utf8");
    const datos = desplazamiento + 30 + zip.readUInt16LE(desplazamiento + 26);
    const bytes = inflateRawSync(zip.subarray(datos + 0, datos + comprimido));
    expect(crc32(bytes)).toBe(zip.readUInt32LE(posicion + 16));
    salida.set(nombre, bytes);
    posicion += 46 + largoNombre;
  }
  return salida;
}

describe("formatos de exporte", () => {
  it("el ZIP se abre con zlib y respeta nombres y carpetas", () => {
    const zip = crearZip([
      { ruta: "a/uno.txt", bytes: new TextEncoder().encode("hola ñandú") },
      { ruta: "../b.txt", bytes: new TextEncoder().encode("x") },
    ]);
    const partes = leerZip(zip);
    expect([...partes.keys()]).toEqual(["a/uno.txt", "b.txt"]);
    expect(partes.get("a/uno.txt")?.toString("utf8")).toBe("hola ñandú");
  });

  it("el xlsx trae sus partes, una hoja por pestaña y los importes con decimales", () => {
    const xlsx = crearXlsx([
      {
        nombre: "Ventas",
        columnas: ["Cliente", "Total"],
        filas: [["A & B", { centavos: -12345n }]],
      },
      { nombre: "IVA", columnas: ["Línea"], filas: [] },
    ]);
    const partes = leerZip(xlsx);
    expect([...partes.keys()]).toEqual(
      expect.arrayContaining([
        "[Content_Types].xml",
        "xl/workbook.xml",
        "xl/styles.xml",
        "xl/worksheets/sheet1.xml",
        "xl/worksheets/sheet2.xml",
      ]),
    );
    const hoja = partes.get("xl/worksheets/sheet1.xml")?.toString("utf8");
    expect(hoja).toContain("A &amp; B");
    expect(hoja).toContain("<v>-123.45</v>");
  });
});
