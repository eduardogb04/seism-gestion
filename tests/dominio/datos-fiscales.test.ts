import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  esPeriodoFiscal,
  numeroFiscalConGuion,
  periodoFiscalDe,
} from "../../src/dominio/compartido/fiscal.ts";
import {
  crearImporte,
  redondearMitadLejosDelCero,
} from "../../src/dominio/compartido/importe.ts";
import {
  atajoFacturaA,
  atajoSinCredito,
  creditoFiscalIva,
  erroresDeDesglose,
  type FilaDeDesglose,
} from "../../src/dominio/egresos/desglose.ts";
import { saldoDeFactura } from "../../src/dominio/servicios/cobro.ts";
import {
  letraSugerida,
  numeroDeComprobante,
} from "../../src/dominio/servicios/comprobante-fiscal.ts";
import { totalConIva } from "../../src/dominio/servicios/factura.ts";
import { sumaDeRetenciones } from "../../src/dominio/servicios/retenciones.ts";
import { configuracion } from "./_arnes/propiedad.ts";

/**
 * B1 · Datos fiscales. Las reglas de plata: la retención guardada en el cobro
 * es la suma de sus filas (los saldos no cambian), el desglose de un egreso
 * suma el total exacto y el IVA no se aparta del neto por la alícuota más de
 * un peso, y los atajos de 21 % y 10,5 % cumplen las dos. Montos inventados.
 */

const ars = (centavos: bigint) => crearImporte(centavos, "ARS");
const TOPE = 10n ** 12n;
const montos = fc.bigInt({ min: 100n, max: TOPE });

function milCorridas<Ts>(): fc.Parameters<Ts> {
  return { ...configuracion<Ts>(), numRuns: 1000 };
}

describe("retenciones de un cobro", () => {
  it("sin filas no hay retención", () => {
    expect(sumaDeRetenciones("ARS", [])).toBeNull();
  });

  it("la retención del cobro es la suma de las filas", () => {
    expect(
      sumaDeRetenciones("ARS", [
        { importe: ars(2_100_00n) },
        { importe: ars(350_50n) },
      ]),
    ).toEqual(ars(2_450_50n));
  });

  it("el saldo de la factura es el mismo con una retención única o con sus filas", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 1_000_00n, max: 10n ** 9n }),
        fc.array(fc.bigInt({ min: 1n, max: 50_000n }), {
          minLength: 1,
          maxLength: 5,
        }),
        (neto, filas) => {
          const total = totalConIva(ars(neto), 210);
          const importes = filas.map((centavos) => ({
            importe: ars(centavos),
          }));
          const suma = sumaDeRetenciones("ARS", importes);
          const sumaDirecta = ars(filas.reduce((a, b) => a + b, 0n));
          const cobro = ars(1n);
          const conFilas = saldoDeFactura(total, [
            { importe: cobro, retencion: suma },
          ]);
          const conUnica = saldoDeFactura(total, [
            { importe: cobro, retencion: sumaDirecta },
          ]);
          expect(suma).toEqual(sumaDirecta);
          expect(conFilas).toEqual(conUnica);
        },
      ),
      milCorridas(),
    );
  });
});

describe("desglose fiscal de un egreso", () => {
  const fila = (
    concepto: FilaDeDesglose["concepto"],
    centavos: bigint,
    jurisdiccion: string | null = null,
  ): FilaDeDesglose => ({ concepto, jurisdiccion, centavos });

  it("sin desglose no hay nada que reprochar", () => {
    expect(erroresDeDesglose(ars(1000_00n), [])).toEqual([]);
  });

  it("atajo Factura A 21 %: 12.100,00 son 10.000,00 más 2.100,00", () => {
    expect(atajoFacturaA(ars(12_100_00n), "21")).toEqual([
      fila("neto_21", 10_000_00n),
      fila("iva_21", 2_100_00n),
    ]);
  });

  it("atajo Factura A 10,5 %: 11.050,00 son 10.000,00 más 1.050,00", () => {
    expect(atajoFacturaA(ars(11_050_00n), "10,5")).toEqual([
      fila("neto_105", 10_000_00n),
      fila("iva_105", 1_050_00n),
    ]);
  });

  it("el atajo sin crédito deja todo no gravado", () => {
    expect(atajoSinCredito(ars(500_00n))).toEqual([
      fila("no_gravado", 500_00n),
    ]);
    expect(creditoFiscalIva(atajoSinCredito(ars(500_00n)))).toBe(0n);
  });

  it("para cualquier total, los atajos suman el total exacto y pasan las reglas", () => {
    fc.assert(
      fc.property(
        montos,
        fc.constantFrom("21" as const, "10,5" as const),
        (centavos, alicuota) => {
          const total = ars(centavos);
          const filas = atajoFacturaA(total, alicuota);
          expect(filas.reduce((suma, f) => suma + f.centavos, 0n)).toBe(
            centavos,
          );
          expect(erroresDeDesglose(total, filas)).toEqual([]);
          // El IVA queda a lo sumo a un centavo de neto por la alícuota.
          const [neto, iva] = filas;
          const milesimas = alicuota === "21" ? 210n : 105n;
          const esperado = redondearMitadLejosDelCero(
            (neto?.centavos ?? 0n) * milesimas,
            1000n,
          );
          const diferencia = (iva?.centavos ?? 0n) - esperado;
          expect(diferencia >= -1n && diferencia <= 1n).toBe(true);
        },
      ),
      milCorridas(),
    );
  });

  it("el crédito fiscal es la suma de los IVA", () => {
    expect(
      creditoFiscalIva([
        fila("neto_21", 10_000_00n),
        fila("iva_21", 2_100_00n),
        fila("neto_105", 1_000_00n),
        fila("iva_105", 105_00n),
        fila("percepcion_iibb", 50_00n, "salta"),
      ]),
    ).toBe(2_205_00n);
  });

  it("rechaza si la suma no es el total, al centavo", () => {
    const total = ars(12_100_00n);
    const errores = erroresDeDesglose(total, [
      fila("neto_21", 10_000_00n),
      fila("iva_21", 2_100_01n),
    ]);
    expect(errores).toHaveLength(1);
    expect(errores[0]).toContain("no es igual al total");
  });

  it("acepta el IVA hasta un 2 % (o un peso) del neto por la alícuota y rechaza más allá", () => {
    // Neto 10.000,00: el IVA esperado es 2.100,00; el total se arma con lo cargado.
    const conIva = (iva: bigint) => [
      fila("neto_21", 10_000_00n),
      fila("iva_21", iva),
    ];
    const resultado = (iva: bigint) =>
      erroresDeDesglose(ars(10_000_00n + iva), conIva(iva));
    expect(resultado(2_100_00n)).toEqual([]);
    // 2 % de 2.100,00 = 42,00.
    expect(resultado(2_142_00n)).toEqual([]);
    expect(resultado(2_058_00n)).toEqual([]);
    expect(resultado(2_142_01n)).toHaveLength(1);
    expect(resultado(2_057_99n)).toHaveLength(1);
  });

  it("un neto sin su IVA no cierra, y mezclar alícuotas sí", () => {
    expect(
      erroresDeDesglose(ars(10_000_00n), [fila("neto_21", 10_000_00n)]),
    ).toHaveLength(1);
    expect(
      erroresDeDesglose(ars(14_155_00n), [
        fila("neto_21", 10_000_00n),
        fila("iva_21", 2_100_00n),
        fila("neto_105", 1_000_00n),
        fila("iva_105", 105_00n),
        fila("no_gravado", 950_00n),
      ]),
    ).toEqual([]);
  });

  it("5 % y 2,5 %: validan el IVA contra su neto y suman al crédito fiscal", () => {
    const filas = [
      fila("neto_5", 10_000_00n),
      fila("iva_5", 500_00n),
      fila("neto_25", 4_000_00n),
      fila("iva_25", 100_00n),
    ];
    expect(erroresDeDesglose(ars(14_600_00n), filas)).toEqual([]);
    expect(creditoFiscalIva(filas)).toBe(600_00n);
    const mal5 = erroresDeDesglose(ars(10_600_00n), [
      fila("neto_5", 10_000_00n),
      fila("iva_5", 600_00n),
    ]);
    expect(mal5.join(" ")).toContain("IVA 5 %");
    const mal25 = erroresDeDesglose(ars(10_500_00n), [
      fila("neto_25", 10_000_00n),
      fila("iva_25", 500_00n),
    ]);
    expect(mal25.join(" ")).toContain("IVA 2,5 %");
  });

  it("21 % más una percepción de IIBB de Salta suma el total", () => {
    expect(
      erroresDeDesglose(ars(12_400_00n), [
        fila("neto_21", 10_000_00n),
        fila("iva_21", 2_100_00n),
        fila("percepcion_iibb", 300_00n, "salta"),
      ]),
    ).toEqual([]);
  });

  it("la percepción de IIBB lleva jurisdicción y los importes son positivos", () => {
    const sinJurisdiccion = erroresDeDesglose(ars(300_00n), [
      fila("percepcion_iibb", 300_00n),
    ]);
    expect(sinJurisdiccion.join(" ")).toContain("jurisdicción");
    const conCero = erroresDeDesglose(ars(300_00n), [
      fila("otros", 300_00n),
      fila("exento", 0n),
    ]);
    expect(conCero.join(" ")).toContain("mayor que cero");
  });
});

describe("comprobante emitido", () => {
  it("propone la letra según la condición de IVA del cliente", () => {
    expect(letraSugerida("responsable_inscripto")).toBe("A");
    expect(letraSugerida("monotributo")).toBe("B");
    expect(letraSugerida("exento")).toBe("B");
    expect(letraSugerida("consumidor_final")).toBe("B");
    expect(letraSugerida("no_alcanzado")).toBe("E");
    expect(letraSugerida(null)).toBe("A");
  });

  it("arma el número como A 0003-00001234", () => {
    expect(numeroDeComprobante("A", 3, 1234)).toBe("A 0003-00001234");
    expect(numeroFiscalConGuion(12, 7)).toBe("0012-00000007");
  });

  it("el período fiscal es el mes del día y tiene que ser un mes válido", () => {
    expect(periodoFiscalDe("2026-12-01")).toBe("2026-12");
    expect(esPeriodoFiscal("2026-12")).toBe(true);
    expect(esPeriodoFiscal("2026-13")).toBe(false);
    expect(esPeriodoFiscal("2026-1")).toBe(false);
  });
});
