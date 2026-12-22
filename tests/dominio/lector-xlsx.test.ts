import { describe, expect, it } from "vitest";
import { leerCsv } from "../../src/dominio/bancos/extracto.ts";
import { leerArchivoArca } from "../../src/dominio/impuestos/cruce-arca.ts";
import { leerXlsx } from "../../src/server/formatos/lector-xlsx.ts";
import { crearXlsx } from "../../src/server/formatos/xlsx.ts";
import { crearZip } from "../../src/server/formatos/zip.ts";

type Partes = Readonly<Record<string, string>>;

const planilla = (partes: Partes) =>
  crearZip(
    Object.entries(partes).map(([ruta, xml]) => ({
      ruta,
      bytes: Buffer.from(xml, "utf8"),
    })),
  );

const hoja = (filas: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><worksheet><sheetData>${filas}</sheetData></worksheet>`;

const leer = (filas: string, textos?: string, decimal: "," | "." = ".") =>
  leerXlsx(
    planilla({
      "xl/worksheets/sheet1.xml": hoja(filas),
      ...(textos === undefined
        ? {}
        : { "xl/sharedStrings.xml": `<sst>${textos}</sst>` }),
    }),
    decimal,
  );

describe("lector de .xlsx: planillas legítimas", () => {
  it("lee lo que escribe el generador propio", () => {
    const bytes = crearXlsx([
      {
        nombre: "Movimientos",
        columnas: ["Fecha", "Detalle", "Importe", "Número"],
        filas: [
          ["01/12/2026", 'Pago <ficticio> & "otro"', { centavos: -12345n }, 7],
          [null, " con espacios ", { centavos: 5n }, null],
          [],
        ],
        negritas: [0],
      },
      { nombre: "Otra", columnas: ["x"], filas: [] },
    ]);
    expect(leerXlsx(bytes, ",")).toEqual([
      ["Fecha", "Detalle", "Importe", "Número"],
      ["01/12/2026", 'Pago <ficticio> & "otro"', "-123,45", "7"],
      ["", " con espacios ", "0,05"],
      [],
    ]);
    expect(leerXlsx(bytes, ".")?.[1]?.[2]).toBe("-123.45");
  });

  it("junta los textos compartidos con formato e ignora la fonética", () => {
    const textos = [
      "<si><t>simple</t></si>",
      '<si><r><rPr><b/></rPr><t xml:space="preserve">con </t></r><r><t>formato</t></r><rPh sb="0" eb="1"><t>fonética</t></rPh><phoneticPr fontId="1"/></si>',
      "<si><t>a &amp; b &lt;c&gt; &quot;d&quot; &apos;e&apos; &#241; &#xF1; &nada; &#99999999;</t></si>",
      "<si><t/></si>",
      "<si><t></t></si>",
      "<si>\r\n  <t>sangrado</t>\r\n</si>",
    ].join("\n");
    const celdas = [0, 1, 2, 3, 4, 5, 99]
      .map((n) => `<c t="s"><v>${n}</v></c>`)
      .join("");
    expect(leer(`<row r="1">${celdas}</row>`, textos)).toEqual([
      [
        "simple",
        "con formato",
        "a & b <c> \"d\" 'e' ñ ñ &nada; &#99999999;",
        "",
        "",
        "sangrado",
        "",
      ],
    ]);
  });

  it("respeta cada tipo de celda, las columnas y el separador decimal", () => {
    const filas = `<row r="1" spans="1:9">
      <c r="A1" t="inlineStr"><is><t xml:space="preserve"> en línea </t></is></c>
      <c r="B1" t="str"><f>A1&amp;"x"</f><v>fórmula &amp; texto</v></c>
      <c r="C1" t="d"><v>2026-12-01</v></c>
      <c r="D1" t="n"><v>12.5</v></c>
      <c r='E1' s='2'><v>-3.75</v></c>
      <c r="F1" t="b"><v>1</v></c>
      <c r="G1" t="e"><v>#N/A</v></c>
      <c r="I1"/>
      <c r="AA1" s="1" />
    </row>`;
    const esperado = [
      " en línea ",
      "fórmula & texto",
      "2026-12-01",
      "12,5",
      "-3,75",
    ];
    const leida = leer(filas, undefined, ",");
    expect(leida?.[0]?.slice(0, 5)).toEqual(esperado);
    expect(leida?.[0]).toHaveLength(27);
    expect(leida?.[0]?.slice(5).every((v) => v === "")).toBe(true);
  });

  it("completa filas salteadas, vacías y sin número, y celdas sin referencia", () => {
    expect(
      leer(
        '<row r="2"><c><v>1</v></c><c><v>2</v></c><c r="D2"><v>4</v></c><c><v>5</v></c></row><row/><row r="6" /><row><c></c></row>',
      ),
    ).toEqual([[], ["1", "2", "", "4", "5"], [], [], [], [], [""]]);
  });

  it("sigue la relación de la primera hoja", () => {
    const partes = (relacion: string) => ({
      "xl/workbook.xml":
        '<workbook><sheets><sheet name="a b" sheetId="1" r:id="rId7"/><sheet name="c" sheetId="2" r:id="rId1"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/>${relacion}</Relationships>`,
      "xl/worksheets/sheet1.xml": hoja('<row r="1"><c><v>1</v></c></row>'),
      "xl/worksheets/otra.xml": hoja('<row r="1"><c><v>7</v></c></row>'),
    });
    for (const destino of [
      "worksheets/otra.xml",
      "/xl/worksheets/otra.xml",
      "../xl/worksheets/otra.xml",
    ])
      expect(
        leerXlsx(
          planilla(
            partes(
              `<Relationship Id='rId7' Target='${destino}'></Relationship>`,
            ),
          ),
          ".",
        ),
      ).toEqual([["7"]]);
    expect(leerXlsx(planilla(partes("")), ".")).toEqual([["1"]]);
    expect(
      leerXlsx(
        planilla(
          partes('<Relationship Id="rId7" Target="x" TargetMode="External"/>'),
        ),
        ".",
      ),
    ).toBeNull();
  });

  it("rechaza filas repetidas o fuera de los topes", () => {
    expect(leer('<row r="2"/><row r="2"/>')).toBeNull();
    expect(leer('<row r="20001"/>')).toBeNull();
    expect(leer('<row r="1.5"/>')).toBeNull();
    expect(leer('<row><c r="GS1"/></row>')).toBeNull();
    expect(leer('<row><c r="ZZZZZZZZ1"/></row>')).toBeNull();
    expect(leer('<row><c r="1"/></row>')).toBeNull();
    expect(leer('<row><c r="GR1"/></row>')?.[0]).toHaveLength(200);
  });

  it("devuelve null si no es un ZIP", () => {
    expect(leerXlsx(new Uint8Array(), ".")).toBeNull();
    expect(
      leerXlsx(Buffer.from("no es una planilla".repeat(5)), "."),
    ).toBeNull();
  });
});

describe("lector de .xlsx: casos de borde del recorrido", () => {
  it("admite `>` dentro de un atributo y elementos que se cierran solos", () => {
    expect(
      leerXlsx(
        planilla({
          "xl/workbook.xml":
            '<sheets><sheet name="a > b" r:id="rId7"/></sheets>',
          "xl/_rels/workbook.xml.rels":
            '<Relationship Id="rId7" Target="worksheets/otra.xml"/>',
          "xl/worksheets/otra.xml": hoja(
            '<row r="1"><c t="s"><v>0</v></c><c t="s"><v>1</v></c></row>',
          ),
          "xl/sharedStrings.xml": "<sst><si/><si><t>dos</t></si></sst>",
        }),
        ".",
      ),
    ).toEqual([["", "dos"]]);
  });

  it("no toma etiquetas de comentarios y tolera un `<` suelto en un texto", () => {
    expect(
      leer(
        '<!-- <row r="9"/> --><row r="1"><c t="str"><v>a < b<c</v></c></row>',
      ),
    ).toEqual([["a < b<c"]]);
  });

  it("devuelve null si queda algo sin cerrar", () => {
    for (const filas of [
      "<row><c><v>1</v></c>",
      "<row><c><v>1</v></row>",
      "<row><c><v>1</c></row>",
      '<row r="1><c/></row>',
      '<row><c t="inlineStr"><is><t>a</is></c></row>',
      "<row/><!-- ",
    ])
      expect(leer(filas), filas).toBeNull();
    expect(leer("", "<si><t>a</t>")).toBeNull();
    expect(leer("", "<si><rPh><t>a</t></si>")).toBeNull();
  });

  it("corta cuando los textos repetidos suman demasiado", () => {
    const fila = `<row>${'<c t="s"><v>0</v></c>'.repeat(200)}</row>`;
    const texto = (largo: number) => `<si><t>${"x".repeat(largo)}</t></si>`;
    expect(leer(fila, texto(100_000))?.[0]).toHaveLength(200);
    expect(leer(fila.repeat(2), texto(100_000))).toBeNull();
  });
});

// Con un recorrido que vuelva atrás, cualquiera de estos tarda minutos; el tope es
// holgado para que no falle en una máquina lenta.
describe("lector de .xlsx: el tiempo crece con el tamaño, no con su cuadrado", () => {
  const LARGO = 4 * 1024 * 1024;
  const TOPE_MS = 4000;
  const hasta = (trozo: string) =>
    trozo.repeat(Math.ceil(LARGO / trozo.length));
  const HOJA = "xl/worksheets/sheet1.xml";
  const TEXTOS = "xl/sharedStrings.xml";

  const adversarios: Readonly<Record<string, Partes>> = {
    "si sin cerrar": { [TEXTOS]: hasta("<si>") },
    "si sin `>`": { [TEXTOS]: hasta("<si ") },
    "t sin cerrar": { [TEXTOS]: `<si>${hasta("<t>")}</si>` },
    "rPh sin cerrar": { [TEXTOS]: `<si>${hasta("<rPh>")}</si>` },
    "row sin cerrar": { [HOJA]: hasta("<row>") },
    "row sin `>`": { [HOJA]: hasta("<row ") },
    "c sin cerrar": { [HOJA]: `<row>${hasta("<c>")}</row>` },
    "v sin cerrar": { [HOJA]: `<row><c>${hasta("<v>")}</c></row>` },
    "comillas sin cerrar": { [HOJA]: hasta('<row r="') },
    "comentarios sin cerrar": { [HOJA]: hasta("<!--") },
    "CDATA sin cerrar": { [HOJA]: hasta("<![CDATA[") },
    "`<` sueltos": { [HOJA]: hasta("<"), [TEXTOS]: hasta("< ") },
    "atributo gigante": {
      [HOJA]: `<row a="${hasta("x")}"><c ${hasta("r ")}/></row>`,
    },
    "referencias gigantes": {
      [HOJA]: `<row r="${hasta("9")}"><c r="${hasta("A")}"/></row>`,
    },
    "entidades truncadas": {
      [HOJA]: `<row><c t="str"><v>${hasta("&#1")}</v></c></row>`,
    },
    "relaciones sin `>`": {
      "xl/_rels/workbook.xml.rels": hasta("<Relationship "),
    },
    "hojas sin `>`": { "xl/workbook.xml": hasta("<sheet ") },
    "ruta de hoja enorme": {
      "xl/_rels/workbook.xml.rels": `<Relationship Target="${hasta("a/../")}"/>`,
    },
  };

  for (const [nombre, partes] of Object.entries(adversarios))
    it(nombre, () => {
      const bytes = planilla({ [HOJA]: "", ...partes });
      const antes = performance.now();
      leerXlsx(bytes, ".");
      expect(performance.now() - antes).toBeLessThan(TOPE_MS);
    });

  it("directorio con miles de entradas repetidas", () => {
    const bytes = crearZip(
      Array.from({ length: 20_000 }, () => ({
        ruta: HOJA,
        bytes: Buffer.from("<worksheet/>"),
      })),
    );
    const antes = performance.now();
    expect(leerXlsx(bytes, ".")).toEqual([]);
    expect(performance.now() - antes).toBeLessThan(TOPE_MS);
  });
}, 30_000);

describe("lector de CSV: archivos hostiles", () => {
  it("una fila con millones de columnas o acentos sueltos no frena", () => {
    for (const texto of [
      `fecha;${"\u0301\u0316".repeat(500_000)}`,
      ";".repeat(1_000_000),
      '"'.repeat(1_000_000),
    ]) {
      const antes = performance.now();
      leerCsv(texto);
      expect(performance.now() - antes).toBeLessThan(5000);
    }
  });
});

describe("títulos del archivo de ARCA", () => {
  it("una celda de título enorme no demora la lectura", () => {
    const enorme = `x${"\u0301\u0323".repeat(500_000)}`;
    const inicio = performance.now();
    const { errores } = leerArchivoArca([
      ["título"],
      Array.from({ length: 200 }, () => enorme),
    ]);
    expect(errores.length).toBeGreaterThan(0);
    expect(performance.now() - inicio).toBeLessThan(4_000);
  });
});
