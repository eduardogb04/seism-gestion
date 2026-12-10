import { expect, test } from "vitest";
import {
  clasificarGastoBancario,
  type LineaParaGasto,
  proponerGastosDelMes,
} from "../../src/dominio/bancos/gastos-bancarios.ts";

test.each([
  ["Impuesto a los débitos y créditos 25.413 - cargo", "impuesto_ley_25413"],
  ["Impuesto de sellos", "sellos"],
  ["Retención SIRCREB", "percepcion_iibb"],
  ["Percepción IVA", "percepcion_iva"],
  ["IVA de mantenimiento", "iva"],
  ["Comisión del paquete", "comision"],
  ["Compra de prueba", null],
])("clasifica %s como %s", (descripcion, clase) => {
  expect(clasificarGastoBancario(descripcion)).toBe(clase);
});

function linea(
  id: string,
  descripcion: string,
  importeCentavos: bigint,
  fecha = "2026-12-07",
): LineaParaGasto {
  return { id, fecha, descripcion, importeCentavos };
}

test("agrupa los débitos reconocidos por día, con el desglose del resumen", () => {
  const desconocida = linea("6", "Compra en comercio inventado", -5000n);
  const propuesta = proponerGastosDelMes([
    linea("1", "Comisión de cuenta", -10000n, "2026-12-08"),
    linea("2", "IVA", -2100n, "2026-12-08"),
    linea("3", "Percepción IVA", -300n),
    linea("4", "SIRCREB", -400n),
    linea("5", "Devolución comisión", 300n),
    desconocida,
  ]);
  expect(propuesta.resumen).toMatchObject({
    total: 12800n,
    desglose: [
      { concepto: "neto_21", centavos: 10000n },
      { concepto: "iva_21", centavos: 2100n },
      { concepto: "percepcion_iva", centavos: 300n },
      { concepto: "percepcion_iibb", jurisdiccion: "SIRCREB", centavos: 400n },
    ],
    porDia: [
      { fecha: "2026-12-07", centavos: 700n, idsLineas: ["3", "4"] },
      { fecha: "2026-12-08", centavos: 12100n, idsLineas: ["1", "2"] },
    ],
  });
  expect(propuesta.impuestos).toBeNull();
  expect(propuesta.noReconocidas).toEqual([desconocida]);
});

test("las comisiones sin IVA quedan no gravadas aunque el IVA teórico sea menor a un peso", () => {
  expect(
    proponerGastosDelMes([linea("1", "Comisión", -200n)]).resumen,
  ).toMatchObject({
    desglose: [{ concepto: "no_gravado", centavos: 200n }],
  });
});

test("deduce la parte gravada de la comisión cuando el IVA es menor al esperado", () => {
  expect(
    proponerGastosDelMes([
      linea("1", "Comisión", -15000n),
      linea("2", "IVA", -2100n),
    ]).resumen,
  ).toMatchObject({
    desglose: [
      { concepto: "neto_21", centavos: 10000n },
      { concepto: "iva_21", centavos: 2100n },
      { concepto: "no_gravado", centavos: 5000n },
    ],
  });
});

test("rechaza el resumen si el IVA excede lo que permiten las comisiones", () => {
  expect(
    proponerGastosDelMes([
      linea("1", "Comisión", -10000n),
      linea("2", "IVA", -2500n),
    ]).resumen,
  ).toEqual({ error: "El IVA de las comisiones no cierra: cargalo a mano." });
});

test("los impuestos bancarios solos separan la ley 25.413 de sellos", () => {
  const propuesta = proponerGastosDelMes([
    linea("1", "IMP DEB", -900n),
    linea("2", "Sellos", -100n),
  ]);
  expect(propuesta.resumen).toBeNull();
  expect(propuesta.impuestos).toMatchObject({
    total: 1000n,
    desglose: [
      { concepto: "impuesto_ley_25413", centavos: 900n },
      { concepto: "otros", centavos: 100n },
    ],
  });
});
