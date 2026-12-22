import { describe, expect, it } from "vitest";
import { archivosPorFila } from "../../src/app/catalogo/_abm/escrito.ts";
import {
  filasEnSuLugar,
  filasEscritas,
  indiceDeFila,
  MAXIMO_DE_FILAS,
  MAXIMO_DE_RETENCIONES,
} from "../../src/casos-uso/compartido/filas-escritas.ts";
import {
  lineasEscritas,
  MENSAJE_DEMASIADAS_LINEAS,
} from "../../src/casos-uso/egresos/desglose-de-egreso.ts";

/**
 * Las filas repetidas de un formulario: qué números de fila se aceptan y qué
 * pasa con lo que no entra. Datos inventados.
 */

const ULTIMA = MAXIMO_DE_FILAS - 1;
/** Ninguno está escrito como lo escribe el formulario, o no entra. */
const MALOS = [
  "",
  " 3 ",
  "03",
  "-1",
  "+1",
  "1.5",
  "1e1",
  "0x10",
  "Infinity",
  "NaN",
  String(MAXIMO_DE_FILAS),
  "5000000",
  "9".repeat(400),
];

describe("indiceDeFila", () => {
  it.each(["0", "7", "17", String(ULTIMA)])("acepta «%s»", (texto) => {
    expect(indiceDeFila(texto)).toBe(Number(texto));
  });

  it.each(MALOS)("rechaza «%s»", (texto) => {
    expect(indiceDeFila(texto)).toBeNull();
  });

  it("respeta un máximo menor y no deja pasar el general", () => {
    expect(indiceDeFila("49", 50)).toBe(49);
    expect(indiceDeFila("50", 50)).toBeNull();
    expect(indiceDeFila(String(MAXIMO_DE_FILAS), 1_000_000)).toBeNull();
  });
});

describe("filasEscritas", () => {
  it("junta los campos de cada fila, en orden de número", () => {
    const { filas, sobran } = filasEscritas(
      {
        "linea.2.importe": "20",
        "linea.0.concepto": "no_gravado",
        "linea.0.importe": "10",
        otro: "x",
      },
      "linea",
    );
    expect(sobran).toBe(false);
    expect(filas.map(({ indice }) => indice)).toEqual([0, 2]);
    expect(filas[0]?.campos.concepto).toBe("no_gravado");
  });

  it("acepta la última fila que entra y avisa con una más", () => {
    expect(
      filasEscritas({ [`linea.${ULTIMA}.importe`]: "1" }, "linea"),
    ).toMatchObject({ sobran: false, filas: [{ indice: ULTIMA }] });
    expect(
      filasEscritas({ [`linea.${MAXIMO_DE_FILAS}.importe`]: "1" }, "linea"),
    ).toEqual({ sobran: true, filas: [] });
  });

  it.each(MALOS.filter((texto) => !texto.includes(".")))(
    "una fila con importe y número «%s» no se crea y se avisa",
    (texto) => {
      expect(
        filasEscritas({ [`linea.${texto}.importe`]: "1" }, "linea"),
      ).toEqual({ sobran: true, filas: [] });
    },
  );

  it("una fila de más sin nada escrito no molesta", () => {
    expect(
      filasEscritas(
        { "linea.500.concepto": "exento", "linea.500.importe": " " },
        "linea",
      ).sobran,
    ).toBe(false);
  });

  it("un campo llamado __proto__ queda como un campo más", () => {
    const { filas } = filasEscritas({ "linea.0.__proto__": "x" }, "linea");
    const campos = filas[0]?.campos ?? {};
    expect(Object.keys(campos)).toEqual(["__proto__"]);
    expect(Object.getPrototypeOf(campos)).toBeNull();
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });
});

describe("filasEnSuLugar", () => {
  const CAMPOS = ["tipo", "importe"];

  it("deja huecos vacíos para que cada fila conserve su número", () => {
    expect(
      filasEnSuLugar(
        { "retencion.2.importe": "5", "retencion.2.ajeno": "x" },
        "retencion",
        CAMPOS,
      ),
    ).toEqual([{}, {}, { importe: "5" }]);
  });

  it("sin filas, una lista vacía", () => {
    expect(filasEnSuLugar({}, "retencion", CAMPOS)).toEqual([]);
  });

  it("con filas de más no arma nada", () => {
    expect(
      filasEnSuLugar(
        {
          "retencion.0.importe": "1",
          [`retencion.${MAXIMO_DE_RETENCIONES}.importe`]: "2",
        },
        "retencion",
        CAMPOS,
        MAXIMO_DE_RETENCIONES,
      ),
    ).toBeNull();
  });
});

describe("el desglose de un egreso con líneas de más", () => {
  it("se rechaza entero y lo dice", () => {
    const { errores } = lineasEscritas(
      {
        "linea.0.concepto": "no_gravado",
        "linea.0.importe": "10,00",
        [`linea.${MAXIMO_DE_FILAS}.concepto`]: "no_gravado",
        [`linea.${MAXIMO_DE_FILAS}.importe`]: "5,00",
      },
      "ARS",
    );
    expect(errores).toEqual({ desglose: MENSAJE_DEMASIADAS_LINEAS });
  });
});

describe("archivosPorFila", () => {
  it("solo lee los archivos de filas que entran", async () => {
    const formulario = new FormData();
    for (const n of ["0", String(ULTIMA), "100", "1e1", "03", ""]) {
      formulario.append(`pagina.${n}.archivo`, new File(["a"], "a.pdf"));
    }
    expect(Object.keys(await archivosPorFila(formulario, "pagina"))).toEqual([
      "0",
      String(ULTIMA),
    ]);
  });
});
