import { describe, expect, it } from "vitest";
import {
  CABECERAS_ARCA,
  claveDe,
  cruzar,
  deducirDesglose,
  type EgresoParaCruce,
  filaParaExcelArca,
  type LineaArca,
  leerArchivoArca,
} from "../../src/dominio/impuestos/cruce-arca.ts";

const cuit = "30000000007";
const encabezado = ["Comprobantes de Compras - CUIT 20000000001"];
const fila = [
  "09/12/2026",
  "1 - Factura A",
  "4",
  "12345",
  "",
  "CUIT",
  cuit,
  "Insumos Imaginarios",
  "1",
  "$",
  "100.00",
  "0.00",
  "0.00",
  "21.00",
  "121.00",
];
const linea: LineaArca = {
  fila: 3,
  fecha: "2026-12-09",
  codigoTipo: "1",
  tipo: "factura_a",
  textoTipo: fila[1] ?? "",
  puntoVenta: 4,
  numero: 12345,
  cuit,
  razonSocial: "Insumos Imaginarios",
  moneda: "$",
  netoGravado: 10000n,
  noGravado: 0n,
  exento: 0n,
  iva: 2100n,
  total: 12100n,
};
const egreso: EgresoParaCruce = {
  id: "egreso",
  fecha: linea.fecha,
  concepto: "Insumos",
  centroCosto: "General",
  proveedorId: "proveedor",
  proveedor: linea.razonSocial,
  cuit,
  tipo: "factura_a",
  puntoVenta: 4,
  numero: 12345,
  totalCentavos: 12100n,
  ivaCentavos: 2100n,
};

describe("Excel de ARCA", () => {
  it("lee el CUIT del título y reconoce encabezados en otro orden", () => {
    expect(
      leerArchivoArca([
        encabezado,
        [...CABECERAS_ARCA].reverse(),
        [...fila].reverse(),
      ]),
    ).toEqual({ cuitReceptor: "20000000001", lineas: [linea], errores: [] });
  });

  it("informa títulos inválidos, columnas faltantes y filas rotas", () => {
    expect(
      leerArchivoArca([["Compras"], [...CABECERAS_ARCA]]).errores,
    ).toHaveLength(1);
    expect(
      leerArchivoArca([encabezado, CABECERAS_ARCA.slice(0, -1)]).errores,
    ).toEqual(["Falta la columna Total"]);
    expect(
      leerArchivoArca([encabezado, [...CABECERAS_ARCA], ["31/02/2026"]])
        .errores,
    ).toEqual(["Revisá la fila 3"]);
  });

  it("exporta las quince celdas en pesos con los nombres de ARCA", () => {
    expect(
      filaParaExcelArca({
        ...egreso,
        moneda: "USD",
        cambio: { numerador: 2n, denominador: 1n },
        importeCentavos: 6050n,
        desglose: [
          { concepto: "neto_21", centavos: 5000n },
          { concepto: "iva_21", centavos: 1050n },
        ],
      }),
    ).toEqual([...fila.slice(0, 2), "4", "12345", ...fila.slice(4)]);
  });
});

describe("desglose", () => {
  it.each([
    [2100n, "21"],
    [1050n, "105"],
    [2700n, "27"],
  ] as const)("deduce la alícuota con IVA de %s centavos", (iva, sufijo) => {
    expect(deducirDesglose({ ...linea, iva, total: 10000n + iva })).toEqual({
      ok: true,
      filas: [
        { concepto: `neto_${sufijo}`, centavos: 10000n, jurisdiccion: null },
        { concepto: `iva_${sufijo}`, centavos: iva, jurisdiccion: null },
      ],
    });
  });

  it("revisa alícuotas mezcladas y totales menores a la suma", () => {
    expect(deducirDesglose({ ...linea, iva: 1500n })).toMatchObject({
      ok: false,
      motivo: "Alícuotas mezcladas: cargalo a mano con el desglose.",
    });
    expect(deducirDesglose({ ...linea, total: 12099n })).toMatchObject({
      ok: false,
      motivo: "Los importes no cierran con el total.",
    });
  });

  it("deja la letra C sin detalle y asigna el resto del combustible a otros", () => {
    expect(deducirDesglose({ ...linea, tipo: "factura_c" })).toEqual({
      ok: true,
      filas: [],
    });
    expect(deducirDesglose({ ...linea, total: 12500n })).toMatchObject({
      ok: true,
      filas: [
        { concepto: "neto_21" },
        { concepto: "iva_21" },
        { concepto: "otros", centavos: 400n },
      ],
    });
  });
});

describe("cruce", () => {
  it("clasifica los seis grupos y las líneas que requieren revisión", () => {
    const resultado = cruzar(
      [
        linea,
        { ...linea, fila: 4, numero: 2 },
        { ...linea, fila: 5, numero: 3, total: 20000n },
        { ...linea, fila: 6, numero: 4 },
        { ...linea, fila: 7, numero: 5 },
        { ...linea, fila: 8, numero: 6, tipo: null, codigoTipo: "999" },
      ],
      [
        { ...egreso, totalCentavos: 12200n, ivaCentavos: 2000n },
        {
          ...egreso,
          id: "distinto",
          numero: 2,
          totalCentavos: 12201n,
          fecha: "2026-12-10",
        },
        {
          ...egreso,
          id: "posible",
          numero: null,
          totalCentavos: 20100n,
          fecha: "2026-12-02",
        },
        {
          ...egreso,
          id: "también posible",
          numero: null,
          totalCentavos: 20000n,
          fecha: "2026-12-16",
        },
        {
          ...egreso,
          id: "fuera de plazo",
          numero: null,
          totalCentavos: 20000n,
          fecha: "2026-12-17",
        },
      ],
      new Set([claveDe({ ...linea, numero: 5 })]),
    );
    expect(claveDe(linea)).toBe("30000000007|1|00004|00012345");
    expect(resultado.lineas.map((l) => l.estado)).toEqual([
      "coincide",
      "difiere",
      "posible",
      "solo_arca",
      "no_corresponde",
      "revisar",
    ]);
    expect(resultado.lineas[1]?.diferencias.map(({ campo }) => campo)).toEqual([
      "Total",
      "Fecha",
    ]);
    expect(resultado.lineas[2]?.candidatos.map(({ id }) => id)).toEqual([
      "posible",
      "también posible",
    ]);
    expect(resultado.soloSistema.map(({ egreso: { id } }) => id)).toEqual([
      "fuera de plazo",
    ]);
  });
});
