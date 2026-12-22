import { describe, expect, test } from "vitest";
import { crearIaOpenRouter } from "../../src/adaptadores/ia-openrouter/ia-openrouter.ts";
import {
  ESQUEMA_JSON_COMPROBANTE,
  esquemaLecturaComprobante,
  limpiarTexto,
} from "../../src/casos-uso/ia/lectura-comprobante.ts";

const BUENA = {
  tipoComprobante: "factura_a",
  puntoVenta: 3,
  numero: 1235,
  fecha: "2026-11-18",
  vencimiento: null,
  emisorCuit: "30000000007",
  emisorRazonSocial: "Ferretería\u0000 Ejemplo",
  emisorPais: null,
  receptorCuit: null,
  moneda: "ARS",
  tipoCambio: null,
  total: 124000,
  netos: [{ alicuota: "21", neto: 100000, iva: 21000 }],
  noGravado: null,
  exento: null,
  percepcionIva: null,
  percepcionesIibb: [],
  impuestosInternos: null,
  otros: null,
  confianza: {
    tipo: "alta",
    numero: "alta",
    fecha: "alta",
    proveedor: "alta",
    total: "alta",
    desglose: "alta",
  },
};

describe("esquema de lectura de comprobantes", () => {
  test("acepta lo esperado y limpia los textos", () => {
    const leido = esquemaLecturaComprobante.parse(BUENA);
    expect(leido.emisorRazonSocial).toBe("Ferretería Ejemplo");
  });

  test("el número se copia como está impreso, con ceros; un importe ilegible no tira la lectura", () => {
    const leido = esquemaLecturaComprobante.parse({
      ...BUENA,
      puntoVenta: "0003",
      numero: "00044410",
      netos: [
        { alicuota: "21,00 %", neto: 100, iva: 21 },
        { alicuota: 10.5, neto: null, iva: 5 },
      ],
    });
    expect(leido).toMatchObject({
      puntoVenta: 3,
      numero: 44410,
      netos: [
        { alicuota: "21", neto: 100, iva: 21 },
        { alicuota: "10.5", neto: 0, iva: 5 },
      ],
    });
    expect(
      esquemaLecturaComprobante.parse({ ...BUENA, numero: "0003-00001235" })
        .numero,
    ).toBe(1235);
    expect(
      esquemaLecturaComprobante.safeParse({ ...BUENA, numero: "ilegible" })
        .success,
    ).toBe(false);
  });

  test("es cerrado: un campo de más (una orden del documento) lo rechaza", () => {
    expect(
      esquemaLecturaComprobante.safeParse({
        ...BUENA,
        registrarPago: 1_000_000,
      }).success,
    ).toBe(false);
  });

  test("rechaza importes negativos, tipos inventados y fechas raras", () => {
    expect(
      esquemaLecturaComprobante.safeParse({ ...BUENA, total: -1 }).success,
    ).toBe(false);
    expect(
      esquemaLecturaComprobante.safeParse({ ...BUENA, tipoComprobante: "pago" })
        .success,
    ).toBe(false);
    expect(
      esquemaLecturaComprobante.safeParse({ ...BUENA, fecha: "mañana" })
        .success,
    ).toBe(false);
  });

  test("limpiarTexto recorta y saca caracteres de control", () => {
    expect(limpiarTexto(5)("  a\u0007b\n\nc  def")).toBe("ab c ");
  });
});

describe("adaptador de OpenRouter (sin red)", () => {
  const respuesta = (cuerpo: unknown, estado = 200) =>
    Promise.resolve(new Response(JSON.stringify(cuerpo), { status: estado }));
  const configuracion = {
    leer: (clave: string) =>
      Promise.resolve(
        clave === "ia.modelo.lectura" ? "proveedor/modelo" : null,
      ),
  };

  test("manda la imagen y el esquema, y devuelve el costo real en micro-dólares", async () => {
    const pedidos: { url: string; cuerpo: Record<string, unknown> }[] = [];
    const ia = crearIaOpenRouter({
      llave: "llave-de-prueba",
      configuracion,
      pedir: ((url: string, init: { body: string }) => {
        pedidos.push({ url, cuerpo: JSON.parse(init.body) });
        return respuesta({
          model: "proveedor/modelo",
          choices: [{ message: { content: '{"a":1}' } }],
          usage: { total_tokens: 100, cost: 0.000347 },
        });
      }) as typeof fetch,
    });
    const r = await ia.responder({
      perfil: "lectura-comprobante",
      entrada: "transcribí",
      instrucciones: "sistema",
      adjuntos: [{ mime: "image/jpeg", base64: "AAAA" }],
      esquemaJson: { type: "object" },
    });
    expect(r.costoMicroUsd).toBe(347n);
    expect(r.salida).toEqual({ a: 1 });
    expect(pedidos[0]?.url).toBe(
      "https://openrouter.ai/api/v1/chat/completions",
    );
    expect(pedidos[0]?.cuerpo.model).toBe("proveedor/modelo");
    expect(pedidos[0]?.cuerpo.temperature).toBe(0);
    expect(JSON.stringify(pedidos[0]?.cuerpo)).not.toContain("llave-de-prueba");
  });

  test("si el modelo no admite json_schema, reintenta con json_object", async () => {
    let llamadas = 0;
    const ia = crearIaOpenRouter({
      llave: "x",
      configuracion,
      pedir: (() => {
        llamadas += 1;
        return llamadas === 1
          ? respuesta({ error: "no" }, 400)
          : respuesta({
              choices: [{ message: { content: '```json\n{"b":2}\n```' } }],
              usage: { total_tokens: 10, cost: 0 },
            });
      }) as typeof fetch,
    });
    const r = await ia.responder({
      perfil: "lectura-retencion",
      entrada: "x",
      esquemaJson: { type: "object" },
    });
    expect(llamadas).toBe(2);
    expect(r.salida).toEqual({ b: 2 });
  });

  test("una demora o una saturación pasajera se reintenta una sola vez", async () => {
    const buena = () =>
      respuesta({
        choices: [{ message: { content: '{"b":2}' } }],
        usage: { total_tokens: 10, cost: 0 },
      });
    const demora = () =>
      Promise.reject(new DOMException("tarde", "TimeoutError"));
    const saturado = () => respuesta({ error: "saturado" }, 429);
    const pedirCon = (...respuestas: (() => Promise<Response>)[]) => {
      const cola = [...respuestas];
      return crearIaOpenRouter({
        llave: "x",
        configuracion,
        pedir: (() => (cola.shift() ?? buena)()) as typeof fetch,
      }).responder({ perfil: "lectura-comprobante", entrada: "x" });
    };
    expect((await pedirCon(demora)).salida).toEqual({ b: 2 });
    expect((await pedirCon(saturado)).salida).toEqual({ b: 2 });
    await expect(pedirCon(demora, saturado)).rejects.toThrow("IA-0003");
    await expect(pedirCon(saturado, demora)).rejects.toThrow("IA-0003");
  });

  test("un error de HTTP es IA-0003 y no lleva la llave", async () => {
    const ia = crearIaOpenRouter({
      llave: "llave-secreta",
      configuracion,
      pedir: (() => respuesta({ error: "caído" }, 502)) as typeof fetch,
    });
    const error = await ia
      .responder({ perfil: "lectura-comprobante", entrada: "x" })
      .catch((e: unknown) => e);
    expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).toContain(
      "IA-0003",
    );
    expect(
      JSON.stringify(error, Object.getOwnPropertyNames(error)),
    ).not.toContain("llave-secreta");
  });
});

describe("alícuotas escritas de otra forma (respuesta real del modelo, 02/12)", () => {
  test("«21.00», «21 %», «10,5» y el número 27 se aceptan como la alícuota de la lista", () => {
    for (const [escrita, esperada] of [
      ["21.00", "21"],
      ["21 %", "21"],
      ["10,5", "10.5"],
      [27, "27"],
    ] as const) {
      const leida = esquemaLecturaComprobante.safeParse({
        ...BUENA,
        netos: [{ alicuota: escrita, neto: 187378, iva: 39349.38 }],
      });
      expect(leida.success).toBe(true);
      expect(leida.data?.netos[0]?.alicuota).toBe(esperada);
    }
  });

  test("una alícuota que no existe sigue sin valer", () => {
    expect(
      esquemaLecturaComprobante.safeParse({
        ...BUENA,
        netos: [{ alicuota: "19", neto: 1, iva: 1 }],
      }).success,
    ).toBe(false);
  });

  test("al modelo se le sigue pidiendo la lista cerrada", () => {
    expect(JSON.stringify(ESQUEMA_JSON_COMPROBANTE)).toContain('"10.5"');
  });
});
