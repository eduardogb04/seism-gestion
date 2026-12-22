import { describe, expect, test } from "vitest";
import {
  cruzarComprobante,
  cuitConocidoParecido,
  desgloseDe,
  type LecturaComprobante,
  reacomodarAlicuotas,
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

  test("el QR gana; si el desglose suma el total del QR, lo mal leído fue el total", () => {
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
    expect(cruzado.notas.some((n) => n.includes("total"))).toBe(true);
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

  test("QR ajeno se anota y CUIT inválido queda dudoso", () => {
    const cruzado = cruzarComprobante({
      lectura: { ...vacia, tipo: "ticket", emisorCuit: "30000000008" },
      qr: null,
      qrAjeno: true,
      cuitPropio: null,
    });
    expect(cruzado.notas.some((n) => n.includes("no es el de ARCA"))).toBe(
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
    // Ya quedó bien: se cuenta, pero no se alarma.
    expect(cruzado.avisos.filter((a) => a.includes("QR"))).toEqual([]);
    expect(cruzado.notas.join(" ")).toContain("número");
    expect(cruzado.notas.join(" ")).toContain("no trae fecha, moneda");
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

describe("lo que el QR corrige no alarma; lo que puede ser otra factura, sí", () => {
  const qr = leerQrArca(
    qrDe(OFICIAL.replace('"DOL"', '"PES"').replace('"ctz":65', '"ctz":1')),
  );
  const lectura: LecturaComprobante = {
    ...vacia,
    tipo: "factura_a",
    puntoVenta: 10,
    numero: 94,
    fecha: "2020-10-13",
    emisorCuit: "30000000007",
    moneda: "ARS",
    totalCentavos: 1210000n,
    netos: [{ alicuota: "21", netoCentavos: 1000000n, ivaCentavos: 210000n }],
  };
  const cruzar = (cambio: Partial<LecturaComprobante>, conQr = qr) =>
    cruzarComprobante({
      lectura: { ...lectura, ...cambio },
      qr: conQr,
      qrAjeno: false,
      cuitPropio: "20000000001",
    });

  test("todo igual: sin avisos ni notas", () => {
    expect(cruzar({})).toMatchObject({ avisos: [], notas: [], dudosos: [] });
  });

  test.each<[string, Partial<LecturaComprobante>]>([
    ["número", { numero: 944 }],
    ["punto de venta", { puntoVenta: 1 }],
    ["fecha", { fecha: "2020-01-13" }],
    ["CUIT", { emisorCuit: "300000000007" }],
    // Cierra de casualidad, pero el número y el total son los mismos.
    ["CUIT", { emisorCuit: "30000000015" }],
    ["tipo", { tipo: "factura_b" }],
    ["total", { totalCentavos: 1700000n }],
  ])("%s mal copiado: gana el QR y queda como nota", (nombre, cambio) => {
    const cruzado = cruzar(cambio);
    expect(cruzado.avisos).toEqual([]);
    expect(cruzado.notas).toHaveLength(1);
    expect(cruzado.notas[0]).toContain(nombre);
    expect(cruzado).toMatchObject({
      tipo: "factura_a",
      numero: 94,
      puntoVenta: 10,
      fecha: "2020-10-13",
      emisorCuit: "30000000007",
      totalCentavos: 1210000n,
    });
  });

  test("otro emisor con un CUIT que cierra, otra moneda u otro total sin respaldo: aviso", () => {
    for (const cambio of [
      { emisorCuit: "30000000015", numero: 95 },
      { moneda: "USD" as const },
      {
        totalCentavos: 12100000n,
        netos: [
          { alicuota: "21", netoCentavos: 10000000n, ivaCentavos: 2100000n },
        ],
      },
    ]) {
      expect(cruzar(cambio).avisos.join(" ")).toContain("Gana el QR");
    }
  });

  test("tique factura A: es su propio tipo, lleva desglose y «ticket» no es una diferencia", () => {
    const tique = leerQrArca(
      qrDe(
        OFICIAL.replace('"DOL"', '"PES"').replace(
          '"tipoCmp":1',
          '"tipoCmp":81',
        ),
      ),
    );
    const cruzado = cruzar({ tipo: "ticket" }, tique);
    expect(cruzado.tipo).toBe("tique_factura_a");
    expect(cruzado.desglose).toHaveLength(2);
    expect(cruzado.avisos).toEqual([]);
    expect(cruzado.notas).toEqual([]);
  });

  test("un CUIT de receptor mal copiado no dice que la factura es de otro", () => {
    const con = (receptorCuit: string) =>
      cruzar({ receptorCuit }, null).avisos.some((a) => a.includes("receptor"));
    expect(con("200000000001")).toBe(false);
    expect(con("30000000015")).toBe(true);
  });

  test("«Importe Otros Tributos» repetido con sus percepciones se cuenta una vez", () => {
    const cruzado = cruzar(
      {
        totalCentavos: 1250000n,
        percepcionIvaCentavos: 30000n,
        percepcionesIibb: [{ jurisdiccion: "catamarca", centavos: 10000n }],
        otrosCentavos: 40000n,
      },
      null,
    );
    expect(cruzado.desglose.map((f) => f.concepto)).not.toContain("otros");
    expect(cruzado.desglose.reduce((s, f) => s + f.centavos, 0n)).toBe(
      1250000n,
    );
    expect(cruzado.avisos).toEqual([]);
  });

  test("una diferencia de más de un peso que se absorbe queda anotada", () => {
    const cruzado = cruzar({ totalCentavos: 1220000n }, null);
    expect(cruzado.avisos).toEqual([]);
    expect(cruzado.notas.join(" ")).toContain("100,00 en «Otros»");
  });
});

describe("reacomodarAlicuotas: neto × % = IVA", () => {
  const n27 = {
    alicuota: "27",
    netoCentavos: 9000000n,
    ivaCentavos: 2430000n,
  };
  const n21 = { alicuota: "21", netoCentavos: 800000n, ivaCentavos: 168000n };
  const ordenar = (r: ReturnType<typeof reacomodarAlicuotas>) => ({
    ...r,
    netos: [...r.netos].sort((a, b) => b.alicuota.localeCompare(a.alicuota)),
  });

  test.each([
    ["bien leídas", [n27, n21]],
    [
      "netos cruzados (renglones corridos)",
      [
        { ...n27, netoCentavos: n21.netoCentavos },
        { ...n21, netoCentavos: n27.netoCentavos },
      ],
    ],
    [
      "porcentajes cruzados",
      [
        { ...n27, alicuota: "21" },
        { ...n21, alicuota: "27" },
      ],
    ],
    ["todo al 21 %", [{ ...n27, alicuota: "21" }, n21]],
    [
      "con una fila en cero",
      [n27, n21, { alicuota: "10.5", netoCentavos: 0n, ivaCentavos: 0n }],
    ],
  ])("%s", (_, leidas) => {
    expect(ordenar(reacomodarAlicuotas(leidas))).toEqual({
      netos: [n27, n21],
      cierra: true,
    });
  });

  test("si ninguna combinación cierra, no inventa: queda como vino y avisa", () => {
    const mal = [{ ...n21, ivaCentavos: 99999n }];
    expect(reacomodarAlicuotas(mal)).toEqual({ netos: mal, cierra: false });
    const cruzado = cruzarComprobante({
      lectura: { ...vacia, tipo: "factura_a", netos: mal },
      qr: null,
      qrAjeno: false,
      cuitPropio: null,
    });
    expect(cruzado.avisos.join(" ")).toContain("no corresponde a su neto");
    expect(cruzado.dudosos).toContain("desglose");
  });
});

test("cuitConocidoParecido corrige un solo dígito y solo si hay un único candidato", () => {
  const conocidos = ["30-00000000-7", "20000000001"];
  expect(cuitConocidoParecido("3000000007", conocidos)).toBe("30000000007");
  expect(cuitConocidoParecido("300000000007", conocidos)).toBe("30000000007");
  expect(cuitConocidoParecido("30000000008", conocidos)).toBe("30000000007");
  // Cierra: es otro proveedor, no uno mal copiado.
  expect(cuitConocidoParecido("30000000015", conocidos)).toBeNull();
  expect(cuitConocidoParecido("99999999999", conocidos)).toBeNull();
  // Dos posibles: no se elige.
  expect(
    cuitConocidoParecido("30000000017", ["30000000007", "30000000015"]),
  ).toBeNull();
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
