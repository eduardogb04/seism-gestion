/**
 * Un .xlsx mínimo (hojas con texto, números e importes; encabezados y totales
 * en negrita) escrito a mano sobre el ZIP propio: sin dependencias.
 */

import { crearZip } from "./zip.ts";

/** Una celda: texto, un número, un importe en centavos (se escribe con dos decimales) o vacía. */
export type Celda =
  | string
  | number
  | { readonly centavos: bigint }
  | null
  | undefined;

export interface Hoja {
  /** Hasta 31 caracteres y sin `: \ / ? * [ ]`. */
  readonly nombre: string;
  readonly columnas: readonly string[];
  readonly filas: readonly (readonly Celda[])[];
  /** Posiciones (desde 0) de las filas de `filas` que van en negrita: los totales. */
  readonly negritas?: readonly number[];
}

const escapar = (texto: string): string =>
  texto
    // biome-ignore lint/suspicious/noControlCharactersInRegex: XML 1.0 no admite esos caracteres
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

/** `A`, `B`... `AA`: la letra de la columna `indice` (desde 0). */
export function letraDeColumna(indice: number): string {
  let resto = indice;
  let letra = "";
  do {
    letra = String.fromCharCode(65 + (resto % 26)) + letra;
    resto = Math.floor(resto / 26) - 1;
  } while (resto >= 0);
  return letra;
}

/** Los centavos como número de la hoja: `12345n` es `123.45`. */
const comoNumero = (centavos: bigint): string => {
  const negativo = centavos < 0n;
  const positivo = negativo ? -centavos : centavos;
  const texto = `${positivo / 100n}.${(positivo % 100n).toString().padStart(2, "0")}`;
  return negativo ? `-${texto}` : texto;
};

// Estilos: 0 normal, 1 negrita (encabezado/total texto), 2 importe, 3 importe en negrita.
function celda(valor: Celda, ref: string, negrita: boolean): string {
  if (valor === null || valor === undefined || valor === "") {
    return "";
  }
  if (typeof valor === "string") {
    return `<c r="${ref}" t="inlineStr" s="${negrita ? 1 : 0}"><is><t xml:space="preserve">${escapar(valor)}</t></is></c>`;
  }
  if (typeof valor === "number") {
    return `<c r="${ref}" s="${negrita ? 1 : 0}"><v>${valor}</v></c>`;
  }
  return `<c r="${ref}" s="${negrita ? 3 : 2}"><v>${comoNumero(valor.centavos)}</v></c>`;
}

function xmlDeHoja(hoja: Hoja): string {
  const negritas = new Set(hoja.negritas ?? []);
  const filas: string[] = [];
  const encabezado = hoja.columnas
    .map((texto, i) => celda(texto, `${letraDeColumna(i)}1`, true))
    .join("");
  filas.push(`<row r="1">${encabezado}</row>`);
  hoja.filas.forEach((fila, f) => {
    const numero = f + 2;
    const celdas = fila
      .map((valor, i) =>
        celda(valor, `${letraDeColumna(i)}${numero}`, negritas.has(f)),
      )
      .join("");
    filas.push(`<row r="${numero}">${celdas}</row>`);
  });
  const columnas = hoja.columnas
    .map(
      (texto, i) =>
        `<col min="${i + 1}" max="${i + 1}" width="${Math.min(40, Math.max(12, texto.length + 4))}" customWidth="1"/>`,
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${columnas}</cols><sheetData>${filas.join("")}</sheetData></worksheet>`;
}

const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00;[Red]-#,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/** El nombre de hoja que Excel acepta. */
const nombreDeHoja = (nombre: string): string =>
  nombre.replace(/[:\\/?*[\]]/g, "-").slice(0, 31);

export function crearXlsx(hojas: readonly Hoja[]): Buffer {
  const texto = (s: string) => new TextEncoder().encode(s);
  const nombres = hojas.map((h) => nombreDeHoja(h.nombre));
  const archivos = [
    {
      ruta: "[Content_Types].xml",
      bytes: texto(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${hojas
          .map(
            (_, i) =>
              `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
          )
          .join("")}</Types>`,
      ),
    },
    {
      ruta: "_rels/.rels",
      bytes: texto(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      ),
    },
    {
      ruta: "xl/workbook.xml",
      bytes: texto(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${nombres
          .map(
            (n, i) =>
              `<sheet name="${escapar(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
          )
          .join("")}</sheets></workbook>`,
      ),
    },
    {
      ruta: "xl/_rels/workbook.xml.rels",
      bytes: texto(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas
          .map(
            (_, i) =>
              `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
          )
          .join(
            "",
          )}<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
      ),
    },
    { ruta: "xl/styles.xml", bytes: texto(ESTILOS) },
    ...hojas.map((h, i) => ({
      ruta: `xl/worksheets/sheet${i + 1}.xml`,
      bytes: texto(xmlDeHoja(h)),
    })),
  ];
  return crearZip(archivos);
}
