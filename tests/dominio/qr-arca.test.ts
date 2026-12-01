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
    expect(
      leerQrArca(qrDe(OFICIAL.replace("2020-10-13", "2020-13-45"))),
    ).toBeNull();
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

  test("el desglose que no suma el total se avisa; con 1 centavo de diferencia por línea no", () => {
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
    const mal = cruzarComprobante({
      lectura: {
        ...base,
        netos: [{ alicuota: "21", netoCentavos: 100000n, ivaCentavos: 21500n }],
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
    netos: [{ alicuota: "5", netoCentavos: 1000n, ivaCentavos: 50n }],
    percepcionesIibb: [{ jurisdiccion: "catamarca", centavos: 300n }],
  });
  expect(filas.map((f) => f.concepto)).toEqual(["percepcion_iibb", "otros"]);
  expect(avisos).toHaveLength(1);
});
