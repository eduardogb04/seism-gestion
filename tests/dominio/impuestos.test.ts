import { describe, expect, it } from "vitest";
import {
  CONFIGURACION_POR_DEFECTO,
  calcularIibb,
  escribirConfiguracionImpuestos,
  leerConfiguracionImpuestos,
} from "../../src/dominio/impuestos/ingresos-brutos.ts";
import { armarLibroDeCompras } from "../../src/dominio/impuestos/libro-compras.ts";
import {
  armarLibroIvaDigital,
  LARGO_COMPRAS_ALICUOTAS,
  LARGO_COMPRAS_COMPROBANTES,
  LARGO_VENTAS_ALICUOTAS,
  LARGO_VENTAS_COMPROBANTES,
} from "../../src/dominio/impuestos/libro-iva-digital.ts";
import {
  armarLibroDeVentas,
  type ComprobanteDeVenta,
} from "../../src/dominio/impuestos/libro-ventas.ts";
import { aPesos } from "../../src/dominio/impuestos/pesos.ts";
import {
  encadenarPosiciones,
  posicionDeIva,
} from "../../src/dominio/impuestos/posicion-iva.ts";
import { armarRetenciones } from "../../src/dominio/impuestos/retenciones-sufridas.ts";

const venta = (
  extra: Partial<ComprobanteDeVenta> = {},
): ComprobanteDeVenta => ({
  id: "f1",
  tipo: "factura",
  fecha: "2026-11-10",
  letra: "A",
  puntoVenta: 3,
  numeroComprobante: 1234,
  numeroTexto: "A 0003-00001234",
  cliente: "Minera Ñandú S.A.",
  cuit: "30-11111111-8",
  condicionIva: "responsable_inscripto",
  netoCentavos: 100000n,
  moneda: "ARS",
  alicuotaMilesimas: 210,
  cambio: null,
  ...extra,
});

describe("conversión a pesos", () => {
  it("ARS no cambia; USD usa el cambio del comprobante", () => {
    expect(aPesos(12345n, "ARS", null)).toBe(12345n);
    // USD 1.000,00 a 1.184,25
    expect(
      aPesos(100000n, "USD", { numerador: 118425n, denominador: 100n }),
    ).toBe(118425000n);
  });
  it("USD sin cambio no se convierte", () => {
    expect(aPesos(100n, "USD", null)).toBeNull();
  });
  it("redondea al centavo, mitad lejos del cero, y el negativo es simétrico", () => {
    const c = { numerador: 3n, denominador: 2n };
    expect(aPesos(1n, "USD", c)).toBe(2n);
    expect(aPesos(-1n, "USD", c)).toBe(-2n);
  });
});

describe("libro IVA ventas", () => {
  it("calcula IVA sobre el neto en pesos y excluye internos y otros meses", () => {
    const libro = armarLibroDeVentas(
      [
        venta(),
        venta({ id: "f2", fecha: "2026-10-31" }),
        venta({ id: "f3", tipo: "interno", numeroTexto: "CI-2026-0001" }),
      ],
      "2026-11",
    );
    expect(libro.filas).toHaveLength(1);
    expect(libro.totales.netoGravado).toBe(100000n);
    expect(libro.totales.iva).toBe(21000n);
    expect(libro.totales.total).toBe(121000n);
  });
  it("la nota de crédito resta", () => {
    const libro = armarLibroDeVentas(
      [
        venta(),
        venta({
          id: "n1",
          tipo: "nota_credito",
          netoCentavos: 40000n,
          numeroComprobante: 5,
        }),
      ],
      "2026-11",
    );
    expect(libro.totales.netoGravado).toBe(60000n);
    expect(libro.totales.iva).toBe(12600n);
    expect(libro.totales.total).toBe(72600n);
    expect(libro.filas.find((f) => f.id === "n1")?.total).toBe(-48400n);
  });
  it("una factura en USD se convierte; sin cambio no suma y se marca", () => {
    const usd = venta({
      moneda: "USD",
      netoCentavos: 100000n,
      cambio: { numerador: 118425n, denominador: 100n },
    });
    const libro = armarLibroDeVentas(
      [usd, venta({ id: "x", moneda: "USD", cambio: null })],
      "2026-11",
    );
    expect(libro.totales.netoGravado).toBe(118425000n);
    expect(libro.totales.iva).toBe(24869250n);
    expect(libro.filas.find((f) => f.id === "x")?.sinTipoDeCambio).toBe(true);
    // el total original está en dólares con IVA
    expect(libro.filas.find((f) => f.id === "f1")?.totalOriginal).toBe(121000n);
  });
  it("alícuota cero va a no gravado y la letra E a exento", () => {
    const libro = armarLibroDeVentas(
      [
        venta({ id: "a", alicuotaMilesimas: 0 }),
        venta({ id: "e", letra: "E" }),
      ],
      "2026-11",
    );
    expect(libro.totales.iva).toBe(0n);
    expect(libro.totales.noGravado).toBe(100000n);
    expect(libro.totales.exento).toBe(100000n);
    expect(libro.totales.neto).toBe(200000n);
  });
  it("marca lo cargado sin letra ni punto de venta", () => {
    const libro = armarLibroDeVentas(
      [
        venta({
          letra: null,
          puntoVenta: null,
          numeroComprobante: null,
          numeroTexto: "0001-1",
        }),
      ],
      "2026-11",
    );
    expect(libro.filas[0]?.sinNumeracion).toBe(true);
  });
});

const egreso = (extra = {}) => ({
  id: "e1",
  fecha: "2026-11-05",
  periodoFiscal: null,
  tipoComprobante: "factura_a",
  puntoVenta: 12,
  numeroFiscal: 99,
  numeroTexto: null,
  proveedor: "Proveedora S.R.L.",
  cuit: "30-22222222-1",
  importeCentavos: 12100n,
  moneda: "ARS",
  cambio: null,
  comprobanteId: null,
  desglose: [
    { concepto: "neto_21", jurisdiccion: null, centavos: 10000n },
    { concepto: "iva_21", jurisdiccion: null, centavos: 2100n },
  ],
  ...extra,
});

describe("libro IVA compras", () => {
  it("la factura A con desglose da crédito fiscal", () => {
    const libro = armarLibroDeCompras([egreso()], "2026-11");
    expect(libro.totales.creditoFiscal).toBe(2100n);
    expect(libro.totales.total).toBe(12100n);
  });
  it("la A sin desglose queda «sin detalle» y sin crédito", () => {
    const libro = armarLibroDeCompras([egreso({ desglose: [] })], "2026-11");
    expect(libro.filas[0]?.sinDetalle).toBe(true);
    expect(libro.totales.creditoFiscal).toBe(0n);
    expect(libro.totales.total).toBe(12100n);
  });
  it("va por período fiscal y no entran recibos, liquidaciones ni sin tipo", () => {
    const libro = armarLibroDeCompras(
      [
        egreso({ periodoFiscal: "2026-12" }),
        egreso({ id: "r", tipoComprobante: "recibo" }),
        egreso({ id: "l", tipoComprobante: "liquidacion" }),
        egreso({ id: "s", tipoComprobante: "sin_comprobante" }),
        egreso({ id: "n", tipoComprobante: null }),
      ],
      "2026-11",
    );
    expect(libro.filas).toHaveLength(0);
    expect(
      armarLibroDeCompras([egreso({ periodoFiscal: "2026-12" })], "2026-12")
        .filas,
    ).toHaveLength(1);
  });
  it("la nota de crédito A resta crédito y percepciones", () => {
    const libro = armarLibroDeCompras(
      [
        egreso({
          tipoComprobante: "nc_a",
          importeCentavos: 12200n,
          desglose: [
            { concepto: "neto_21", jurisdiccion: null, centavos: 10000n },
            { concepto: "iva_21", jurisdiccion: null, centavos: 2100n },
            {
              concepto: "percepcion_iibb",
              jurisdiccion: "salta",
              centavos: 100n,
            },
          ],
        }),
      ],
      "2026-11",
    );
    expect(libro.totales.creditoFiscal).toBe(-2100n);
    expect(libro.filas[0]?.percepcionesIibb).toEqual([
      { jurisdiccion: "salta", centavos: -100n },
    ]);
    expect(libro.totales.total).toBe(-12200n);
  });
  it("la B sin desglose va a no gravado, sin crédito", () => {
    const libro = armarLibroDeCompras(
      [egreso({ tipoComprobante: "factura_c", desglose: [] })],
      "2026-11",
    );
    expect(libro.totales.noGravado).toBe(12100n);
    expect(libro.totales.creditoFiscal).toBe(0n);
    expect(libro.filas[0]?.sinDetalle).toBe(false);
  });
  it("convierte a pesos línea por línea", () => {
    const libro = armarLibroDeCompras(
      [
        egreso({
          moneda: "USD",
          cambio: { numerador: 1000n, denominador: 1n },
        }),
      ],
      "2026-11",
    );
    expect(libro.totales.creditoFiscal).toBe(2100000n);
    expect(libro.totales.total).toBe(12100000n);
  });
});

describe("posición de IVA", () => {
  const e = (mes: string, d: bigint, c: bigint, r = 0n, p = 0n) => ({
    mes,
    debitoFiscal: d,
    creditoFiscal: c,
    creditoImportacion: 0n,
    retencionesIva: r,
    percepcionesIva: p,
  });
  it("débito − crédito − retenciones − percepciones − saldo anterior", () => {
    const p = posicionDeIva(
      e("2026-11", 100000n, 30000n, 15000n, 5000n),
      10000n,
    );
    expect(p.saldoTecnico).toBe(70000n);
    expect(p.saldoLibreDisponibilidad).toBe(50000n);
    expect(p.resultado).toBe(40000n);
  });
  it("si da negativo es a favor", () => {
    const p = posicionDeIva(e("2026-11", 10000n, 30000n), 0n);
    expect(p.resultado).toBe(-20000n);
  });
  it("el saldo a favor pasa al mes siguiente y se consume", () => {
    const datos: Record<string, ReturnType<typeof e>> = {
      "2026-10": e("2026-10", 10000n, 30000n),
      "2026-11": e("2026-11", 50000n, 10000n),
      "2026-12": e("2026-12", 50000n, 10000n),
    };
    const posiciones = encadenarPosiciones(
      (m) => datos[m] ?? e(m, 0n, 0n),
      "2026-10",
      "2026-12",
      5000n,
    );
    expect(posiciones.map((p) => p.saldoAFavorAnterior)).toEqual([
      5000n,
      25000n,
      0n,
    ]);
    expect(posiciones.map((p) => p.resultado)).toEqual([
      -25000n,
      15000n,
      40000n,
    ]);
  });
});

describe("Ingresos Brutos", () => {
  const config = {
    ...CONFIGURACION_POR_DEFECTO,
    jurisdicciones: [
      { jurisdiccion: "catamarca", coeficiente: 6000, alicuota: 300 },
      { jurisdiccion: "salta", coeficiente: 4000, alicuota: 350 },
    ],
  };
  it("Convenio: base × coeficiente × alícuota, menos retenciones y percepciones", () => {
    const r = calcularIibb(
      config,
      1000000n,
      [{ jurisdiccion: "catamarca", centavos: 5000n }],
      [{ jurisdiccion: "salta", centavos: 1000n }],
    );
    const cat = r.filas.find((f) => f.jurisdiccion === "catamarca");
    const sal = r.filas.find((f) => f.jurisdiccion === "salta");
    expect(cat?.base).toBe(600000n);
    expect(cat?.impuesto).toBe(18000n);
    expect(cat?.saldo).toBe(13000n);
    expect(sal?.base).toBe(400000n);
    expect(sal?.impuesto).toBe(14000n);
    expect(sal?.saldo).toBe(13000n);
    expect(r.sumaDeCoeficientes).toBeNull();
  });
  it("local: toda la base a una jurisdicción", () => {
    const r = calcularIibb(
      { ...config, regimen: "local", jurisdiccionLocal: "catamarca" },
      1000000n,
      [],
      [],
    );
    expect(r.filas).toHaveLength(1);
    expect(r.filas[0]?.base).toBe(1000000n);
    expect(r.filas[0]?.impuesto).toBe(30000n);
  });
  it("sin coeficientes o alícuotas no calcula y avisa", () => {
    const r = calcularIibb(CONFIGURACION_POR_DEFECTO, 1000000n, [], []);
    expect(r.faltantes.length).toBeGreaterThan(0);
    expect(r.filas.every((f) => f.impuesto === null)).toBe(true);
  });
  it("una retención de otra jurisdicción aparece sin configurar", () => {
    const r = calcularIibb(
      config,
      0n,
      [{ jurisdiccion: "jujuy", centavos: 700n }],
      [],
    );
    const j = r.filas.find((f) => f.jurisdiccion === "jujuy");
    expect(j?.sinConfigurar).toBe(true);
    expect(j?.saldo).toBe(-700n);
  });
  it("avisa si los coeficientes no suman 1", () => {
    const r = calcularIibb(
      {
        ...config,
        jurisdicciones: [
          ...config.jurisdicciones.map((j, i) =>
            i === 0 ? { ...j, coeficiente: 5000 } : j,
          ),
        ],
      },
      100n,
      [],
      [],
    );
    expect(r.sumaDeCoeficientes).toBe(9000);
  });
  it("la configuración se guarda y se lee igual", () => {
    const c = { ...config, saldoInicialIva: 123456n, saldoDesde: "2026-11" };
    expect(
      leerConfiguracionImpuestos(escribirConfiguracionImpuestos(c)),
    ).toEqual(c);
    expect(leerConfiguracionImpuestos("basura")).toEqual(
      CONFIGURACION_POR_DEFECTO,
    );
  });
});

describe("retenciones sufridas", () => {
  it("convierte a pesos, separa IVA de IIBB y marca el cobro sin detalle", () => {
    const cobro = {
      cobroId: "c1",
      facturaId: "f1",
      facturaNumero: "A 0003-00001234",
      cliente: "Minera",
      fecha: "2026-11-20",
      moneda: "USD",
      cambio: { numerador: 1000n, denominador: 1n },
      retencionTotalCentavos: 210n,
      retenciones: [
        {
          tipo: "iva",
          jurisdiccion: null,
          importeCentavos: 150n,
          certificado: "1",
          documentoId: "d",
        },
        {
          tipo: "iibb",
          jurisdiccion: "catamarca",
          importeCentavos: 60n,
          certificado: null,
          documentoId: null,
        },
      ],
    };
    const sinDetalle = { ...cobro, cobroId: "c2", retenciones: [] };
    const r = armarRetenciones([cobro, sinDetalle], [], "2026-11");
    expect(r.retencionesIva).toBe(150000n);
    expect(r.retenciones).toEqual([
      { jurisdiccion: "catamarca", centavos: 60000n },
    ]);
    expect(r.filas.some((f) => f.tipo === "sin_detalle")).toBe(true);
    expect(armarRetenciones([cobro], [], "2026-12").filas).toHaveLength(0);
  });
});

describe("Libro IVA Digital: largos de línea", () => {
  const ventas = armarLibroDeVentas(
    [
      venta(),
      venta({
        id: "n",
        tipo: "nota_credito",
        numeroComprobante: 7,
        netoCentavos: 5000n,
      }),
      venta({
        id: "u",
        moneda: "USD",
        numeroComprobante: 8,
        cambio: { numerador: 118425n, denominador: 100n },
      }),
      venta({ id: "z", alicuotaMilesimas: 0, numeroComprobante: 9 }),
      venta({ id: "e", letra: "E", numeroComprobante: 10 }),
    ],
    "2026-11",
  ).filas;
  const compras = armarLibroDeCompras(
    [
      egreso(),
      egreso({
        id: "p",
        numeroFiscal: 100,
        importeCentavos: 13200n,
        desglose: [
          { concepto: "neto_21", jurisdiccion: null, centavos: 10000n },
          { concepto: "iva_21", jurisdiccion: null, centavos: 2100n },
          { concepto: "neto_105", jurisdiccion: null, centavos: 500n },
          { concepto: "iva_105", jurisdiccion: null, centavos: 52n },
          { concepto: "percepcion_iva", jurisdiccion: null, centavos: 348n },
          {
            concepto: "percepcion_iibb",
            jurisdiccion: "salta",
            centavos: 200n,
          },
        ],
      }),
      egreso({
        id: "c",
        tipoComprobante: "factura_c",
        desglose: [],
        numeroFiscal: 5,
      }),
    ],
    "2026-11",
  ).filas;
  const libro = armarLibroIvaDigital(ventas, compras);
  const lineas = (t: string) => t.split("\r\n").filter((l) => l !== "");

  it("ventas comprobantes: 266", () => {
    const l = lineas(libro.ventasComprobantes);
    expect(l).toHaveLength(5);
    for (const x of l) expect(x).toHaveLength(LARGO_VENTAS_COMPROBANTES);
  });
  it("ventas alícuotas: 62 (una por factura gravada)", () => {
    const l = lineas(libro.ventasAlicuotas);
    expect(l).toHaveLength(3);
    for (const x of l) expect(x).toHaveLength(LARGO_VENTAS_ALICUOTAS);
  });
  it("compras comprobantes: 325 y alícuotas: 84", () => {
    const c = lineas(libro.comprasComprobantes);
    const a = lineas(libro.comprasAlicuotas);
    expect(c).toHaveLength(3);
    expect(a).toHaveLength(3);
    for (const x of c) expect(x).toHaveLength(LARGO_COMPRAS_COMPROBANTES);
    for (const x of a) expect(x).toHaveLength(LARGO_COMPRAS_ALICUOTAS);
  });
  it("caso conocido: factura A 0003-00001234, 21 %", () => {
    const primera =
      lineas(libro.ventasComprobantes).find((x) =>
        x.startsWith("20261110001000030000000000000000123"),
      ) ?? "";
    expect(primera).toBe(
      "20261110" +
        "001" +
        "00003" +
        "00000000000000001234" +
        "00000000000000001234" +
        "80" +
        "00000000030111111118".slice(0, 20) +
        "Minera Nandu S.A.".padEnd(30, " ") +
        "000000000121000" +
        "000000000000000".repeat(7) +
        "PES0001000000" +
        "1" +
        "0" +
        "000000000000000" +
        "00000000",
    );
    const alicuotas = lineas(libro.ventasAlicuotas).filter((x) =>
      x.includes("1234"),
    );
    expect(alicuotas[0]).toBe(
      "001" +
        "00003" +
        "00000000000000001234" +
        "000000000100000" +
        "0005" +
        "000000000021000",
    );
  });
  it("la nota de crédito va en positivo con su tipo 003; la de USD con DOL y cambio de 6 decimales", () => {
    const l = lineas(libro.ventasComprobantes);
    const nc = l.find((x) => x.startsWith("20261110003")) ?? "";
    expect(nc.slice(108, 123)).toBe("000000000006050");
    const usd = l.find((x) => x.includes("00000000000000000008")) ?? "";
    expect(usd.slice(228, 241)).toBe("DOL1184250000");
  });
  it("omite lo que no se puede escribir y lo dice", () => {
    const l = armarLibroIvaDigital(
      armarLibroDeVentas(
        [venta({ letra: null, puntoVenta: null, numeroComprobante: null })],
        "2026-11",
      ).filas,
      armarLibroDeCompras([egreso({ desglose: [] })], "2026-11").filas,
    );
    expect(l.ventasComprobantes).toBe("");
    expect(l.comprasComprobantes).toBe("");
    expect(l.omitidos.map((o) => o.libro)).toEqual(["ventas", "compras"]);
  });
  it("compras a 5 % y 2,5 %: una línea de alícuota por cada una, con sus códigos 0008 y 0009", () => {
    const filas = armarLibroDeCompras(
      [
        egreso({
          importeCentavos: 14600n,
          desglose: [
            { concepto: "neto_5", jurisdiccion: null, centavos: 10000n },
            { concepto: "iva_5", jurisdiccion: null, centavos: 500n },
            { concepto: "neto_25", jurisdiccion: null, centavos: 4000n },
            { concepto: "iva_25", jurisdiccion: null, centavos: 100n },
          ],
        }),
      ],
      "2026-11",
    );
    expect(filas.totales.creditoFiscal).toBe(600n);
    expect(filas.totales.neto).toBe(14000n);
    expect(filas.totales.iva).toBe(600n);
    expect(filas.totales.total).toBe(14600n);
    const digital = armarLibroIvaDigital([], filas.filas);
    const a = lineas(digital.comprasAlicuotas);
    expect(a).toHaveLength(2);
    for (const x of a) expect(x).toHaveLength(LARGO_COMPRAS_ALICUOTAS);
    expect(a.map((x) => x.slice(-19, -15))).toEqual(["0008", "0009"]);
    expect(a[0]?.endsWith("000000000000500")).toBe(true);
    expect(a[1]?.endsWith("000000000000100")).toBe(true);
  });
});
