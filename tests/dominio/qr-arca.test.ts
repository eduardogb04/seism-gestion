import { describe, expect, test } from "vitest";
import {
  cruzarComprobante,
  desgloseDe,
  type LecturaComprobante,
} from "../../src/dominio/ia/cruce-comprobante.ts";
import {
  cuitValido,
  esQrAjeno,
  leerQrArca,
} from "../../src/dominio/ia/qr-arca.ts";

const OFICIAL =
  '{"ver":1,"fecha":"2020-10-13","cuit":30000000007,"ptoVta":10,"tipoCmp":1,"nroCmp":94,"importe":12100,"moneda":"DOL","ctz":65,"tipoDocRec":80,"nroDocRec":20000000001,"tipoCodAut":"E","codAut":70417054367476}';

const qrDe = (json: string, base = "https://www.arca.gob.ar/fe/qr/?p=") =>
  base + Buffer.from(json).toString("base64");

const vacia: LecturaComprobante = {
  tipo: null,
  puntoVenta: null,
  numero: null,
  fecha: null,
  vencimiento: null,
  emisorCuit: null,
  emisorRazonSocial: null,
  receptorCuit: null,
  moneda: null,
  tipoCambio: null,
  totalCentavos: null,
  netos: [],
  noGravadoCentavos: 0n,
  exentoCentavos: 0n,
  percepcionIvaCentavos: 0n,
  percepcionesIibb: [],
  impuestosInternosCentavos: 0n,
  otrosCentavos: 0n,
  confianza: {},
};

describe("leerQrArca", () => {
  test("lee el ejemplo oficial de ARCA", () => {
    expect(leerQrArca(qrDe(OFICIAL))).toEqual({
      fecha: "2020-10-13",
      cuit: "30000000007",
      puntoVenta: 10,
      tipoCmp: 1,
      numero: 94,
      importeCentavos: 1210000n,
      moneda: "DOL",
      cotizacion: "65",
      tipoDocRec: 80,
      nroDocRec: "20000000001",
      tipoCodAut: "E",
      codAut: "70417054367476",
      camposIgnorados: [],
    });
  });

  test("acepta la dirección vieja de AFIP y sin www", () => {
    expect(
      leerQrArca(qrDe(OFICIAL, "https://www.afip.gob.ar/fe/qr/?p=")),
    ).not.toBeNull();
    expect(
      leerQrArca(qrDe(OFICIAL, "https://arca.gob.ar/fe/qr/?p=")),
    ).not.toBeNull();
  });

  test("un QR corrupto o con datos fuera de rango es null", () => {
    expect(leerQrArca("https://www.arca.gob.ar/fe/qr/?p=%%%no")).toBeNull();
    expect(leerQrArca(qrDe("{ no es json"))).toBeNull();
    expect(leerQrArca(qrDe(OFICIAL.replace('"ver":1', '"ver":2')))).toBeNull();
    expect(
      leerQrArca(qrDe(OFICIAL.replace("30000000007", "30000000008"))),
    ).toBeNull();
    expect(
      leerQrArca(qrDe(OFICIAL.replace('"ptoVta":10', '"ptoVta":123456'))),
    ).toBeNull();
    // Una fecha imposible ya no tira el QR entero: se ignora y se avisa.
    expect(
      leerQrArca(qrDe(OFICIAL.replace("2020-10-13", "2020-13-45")))
        ?.camposIgnorados,
    ).toEqual(["fecha"]);
    expect(leerQrArca(qrDe(OFICIAL.replace('"E"', '"X"')))).toBeNull();
  });

  test("otra dirección es null y se marca como ajena", () => {
    const ajeno = qrDe(OFICIAL, "https://arca.gob.ar.malo.example/fe/qr/?p=");
    expect(leerQrArca(ajeno)).toBeNull();
    expect(esQrAjeno(ajeno)).toBe(true);
    expect(esQrAjeno(qrDe(OFICIAL))).toBe(false);
  });
});

test("cuitValido usa el módulo 11", () => {
  expect(cuitValido("30000000007")).toBe(true);
  expect(cuitValido("30-00000000-7")).toBe(true);
  expect(cuitValido("30000000008")).toBe(false);
});

describe("cruzarComprobante", () => {
  const qr = leerQrArca(qrDe(OFICIAL));
  test.each([
    { moneda: "USD", cuit: null, tipo: "factura_exterior" },
    { moneda: "USD", cuit: "30000000008", tipo: "factura_exterior" },
    { moneda: "USD", cuit: "30000000007", tipo: "factura_a" },
    { moneda: "ARS", cuit: null, tipo: "factura_a" },
    { moneda: null, cuit: null, tipo: "factura_a" },
  ] as const)(
    "propone $tipo con moneda $moneda y CUIT $cuit",
    ({ moneda, cuit, tipo }) => {
      const cruzado = cruzarComprobante({
        lectura: { ...vacia, tipo: "factura_a", moneda, emisorCuit: cuit },
        qr: null,
        qrAjeno: false,
        cuitPropio: null,
      });
      expect(cruzado.tipo).toBe(tipo);
      if (tipo === "factura_exterior") {
        expect(cruzado.emisorCuit).toBeNull();
        expect(cruzado.avisos).toEqual([]);
      }
    },
  );

  test.each([
    ["United States", "estados_unidos"],
    ["PAÍSES BAJOS", "paises_bajos"],
    ["Atlantis", null],
  ])("reconoce el país del emisor %s como %s", (emisorPais, pais) => {
    const cruzado = cruzarComprobante({
      lectura: { ...vacia, tipo: "factura_b", moneda: "USD", emisorPais },
      qr: null,
      qrAjeno: false,
      cuitPropio: null,
    });
    expect(cruzado.pais).toBe(pais);
  });

  test("el QR gana y avisa de lo que no coincide", () => {
    const cruzado = cruzarComprobante({
      lectura: {
        ...vacia,
        tipo: "factura_a",
        totalCentavos: 999n,
        numero: 94,
        netos: [
          { alicuota: "21", netoCentavos: 1000000n, ivaCentavos: 210000n },
        ],
      },
      qr,
      qrAjeno: false,
      cuitPropio: "30000000015",
    });
    expect(cruzado.totalCentavos).toBe(1210000n);
    expect(cruzado.moneda).toBe("USD");
    expect(cruzado.tipoCambio).toBe("65");
    expect(cruzado.avisos.some((a) => a.includes("Gana el QR"))).toBe(true);
    expect(cruzado.avisos.some((a) => a.includes("receptor"))).toBe(true);
    expect(cruzado.desglose).toHaveLength(2);
  });

  test("sin CUIT propio cargado no avisa por el receptor", () => {
    const cruzado = cruzarComprobante({
      lectura: vacia,
      qr,
      qrAjeno: false,
      cuitPropio: null,
    });
    expect(cruzado.avisos.some((a) => a.includes("receptor"))).toBe(false);
  });

  test("el desglose que no suma el total se avisa; hasta el 2 % es redondeo y se absorbe", () => {
    const base = { ...vacia, tipo: "factura_a", totalCentavos: 121000n };
    const bien = cruzarComprobante({
      lectura: {
        ...base,
        netos: [{ alicuota: "21", netoCentavos: 100000n, ivaCentavos: 21001n }],
      },
      qr: null,
      qrAjeno: false,
      cuitPropio: null,
    });
    expect(bien.avisos.some((a) => a.includes("no cierra"))).toBe(false);
    // Hasta el 2 % del total es redondeo: sin aviso y el desglose queda justo.
    const redondeo = cruzarComprobante({
      lectura: {
        ...base,
        netos: [{ alicuota: "21", netoCentavos: 100000n, ivaCentavos: 21500n }],
      },
      qr: null,
      qrAjeno: false,
      cuitPropio: null,
    });
    expect(redondeo.avisos.some((a) => a.includes("no cierra"))).toBe(false);
    expect(redondeo.desglose.reduce((s, f) => s + f.centavos, 0n)).toBe(
      121000n,
    );
    const mal = cruzarComprobante({
      lectura: {
        ...base,
        netos: [{ alicuota: "21", netoCentavos: 100000n, ivaCentavos: 25000n }],
      },
      qr: null,
      qrAjeno: false,
      cuitPropio: null,
    });
    expect(mal.avisos.some((a) => a.includes("no cierra"))).toBe(true);
    expect(mal.dudosos).toContain("desglose");
  });

  test("factura B o ticket: sin desglose", () => {
    const cruzado = cruzarComprobante({
      lectura: { ...vacia, tipo: "factura_b", totalCentavos: 5000n },
      qr: null,
      qrAjeno: false,
      cuitPropio: null,
    });
    expect(cruzado.desglose).toEqual([]);
  });

  test("QR ajeno avisa y CUIT inválido queda dudoso", () => {
    const cruzado = cruzarComprobante({
      lectura: { ...vacia, tipo: "ticket", emisorCuit: "30000000008" },
      qr: null,
      qrAjeno: true,
      cuitPropio: null,
    });
    expect(cruzado.avisos.some((a) => a.includes("QR válido de ARCA"))).toBe(
      true,
    );
    expect(cruzado.dudosos).toContain("proveedor");
  });
});

test("desgloseDe manda las alícuotas que no conoce a «Otros»", () => {
  const { filas, avisos } = desgloseDe({
    ...vacia,
    netos: [{ alicuota: "19", netoCentavos: 1000n, ivaCentavos: 190n }],
    percepcionesIibb: [{ jurisdiccion: "catamarca", centavos: 300n }],
  });
  expect(filas.map((f) => f.concepto)).toEqual(["percepcion_iibb", "otros"]);
  expect(avisos).toHaveLength(1);
});

test("desgloseDe discrimina 5 % y 2,5 % sin aviso", () => {
  const { filas, avisos } = desgloseDe({
    ...vacia,
    netos: [
      { alicuota: "5", netoCentavos: 1000n, ivaCentavos: 50n },
      { alicuota: "2.5", netoCentavos: 2000n, ivaCentavos: 50n },
    ],
  });
  expect(filas).toEqual([
    { concepto: "neto_5", jurisdiccion: null, centavos: 1000n },
    { concepto: "iva_5", jurisdiccion: null, centavos: 50n },
    { concepto: "neto_25", jurisdiccion: null, centavos: 2000n },
    { concepto: "iva_25", jurisdiccion: null, centavos: 50n },
  ]);
  expect(avisos).toEqual([]);
});

test("desgloseDe manda el 0 % a no gravado con aviso", () => {
  const { filas, avisos } = desgloseDe({
    ...vacia,
    netos: [{ alicuota: "0", netoCentavos: 1000n, ivaCentavos: 0n }],
  });
  expect(filas).toEqual([
    { concepto: "no_gravado", jurisdiccion: null, centavos: 1000n },
  ]);
  expect(avisos).toHaveLength(1);
});

describe("QR mal armado por el emisor (caso real de una telefónica, con datos ficticios)", () => {
  // Fecha en blanco, moneda vacía y cotización 0: lo demás está bien.
  const ROTO =
    '{"ver":1,"fecha":"    -  -  ","cuit":30000000007,"ptoVta":2466,"tipoCmp":1,"nroCmp":963086,"importe":114788.98,"moneda":"","ctz":0,"tipoDocRec":80,"nroDocRec":20000000001,"tipoCodAut":"E","codAut":86372625385587}';

  test("se aprovecha lo que identifica al comprobante e ignora lo roto", () => {
    const qr = leerQrArca(qrDe(ROTO, "https://www.afip.gob.ar/fe/qr/?p="));
    expect(qr).not.toBeNull();
    expect(qr?.puntoVenta).toBe(2466);
    expect(qr?.numero).toBe(963086);
    expect(qr?.importeCentavos).toBe(11478898n);
    expect(qr?.fecha).toBeNull();
    expect(qr?.moneda).toBeNull();
    expect(qr?.cotizacion).toBeNull();
    expect(qr?.camposIgnorados).toEqual(["fecha", "moneda", "cotización"]);
  });

  test("el número del QR corrige el que la imagen leyó mal, y la fecha queda la leída", () => {
    const qr = leerQrArca(qrDe(ROTO));
    const cruzado = cruzarComprobante({
      lectura: {
        ...vacia,
        tipo: "factura_a",
        puntoVenta: 2466,
        numero: 900986,
        fecha: "2026-09-11",
        moneda: "ARS",
        totalCentavos: 11478898n,
      },
      qr,
      qrAjeno: false,
      cuitPropio: null,
    });
    expect(cruzado.numero).toBe(963086);
    expect(cruzado.fecha).toBe("2026-09-11");
    expect(cruzado.moneda).toBe("ARS");
    expect(cruzado.avisos.join(" ")).toContain("número");
    expect(cruzado.avisos.join(" ")).toContain("vino incompleto");
  });

  test("sin CUIT, punto de venta, número o CAE válidos, el QR no se usa", () => {
    expect(
      leerQrArca(qrDe(ROTO.replace('"nroCmp":963086', '"nroCmp":0'))),
    ).toBeNull();
    expect(
      leerQrArca(qrDe(ROTO.replace('"codAut":86372625385587', '"codAut":""'))),
    ).toBeNull();
  });
});

describe("SeisM nunca es el proveedor (sin QR)", () => {
  const PROPIO = "30000000007";
  const lectura = {
    ...vacia,
    tipo: "factura_c" as const,
    totalCentavos: 213000000n,
  };

  test("si la lectura puso a SeisM como emisor, se usa el otro CUIT", () => {
    const cruzado = cruzarComprobante({
      lectura: { ...lectura, emisorCuit: PROPIO, receptorCuit: "20000000001" },
      qr: null,
      qrAjeno: false,
      cuitPropio: PROPIO,
    });
    expect(cruzado.emisorCuit).toBe("20000000001");
    expect(cruzado.dudosos).toContain("proveedor");
    expect(cruzado.avisos.join(" ")).toContain("confundió a SeisM");
    expect(cruzado.avisos.join(" ")).not.toContain("receptor");
  });

  test("por la razón social, aunque no esté cargado el CUIT de SeisM", () => {
    const cruzado = cruzarComprobante({
      lectura: {
        ...lectura,
        emisorCuit: PROPIO,
        emisorRazonSocial: "SEISM SRL",
        receptorCuit: null,
      },
      qr: null,
      qrAjeno: false,
      cuitPropio: null,
    });
    expect(cruzado.emisorCuit).toBeNull();
    expect(cruzado.emisorRazonSocial).toBeNull();
    expect(cruzado.avisos.join(" ")).toContain("elegilo a mano");
  });
});
