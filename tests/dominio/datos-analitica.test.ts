import { describe, expect, it } from "vitest";
import { crearImporte } from "../../src/dominio/compartido/importe.ts";
import {
  armarCsv,
  celdaDeTextoSegura,
  centavosEnDecimal,
  validarConsulta,
} from "../../src/server/datos/consulta-nucleo.ts";
import { csvDeResumen } from "../../src/server/datos/csv-de-datos.ts";
import {
  diccionarioPara,
  ENTIDADES,
  type EntidadDelDiccionario,
  MEDIDAS,
  type MedidaDelDiccionario,
} from "../../src/server/datos/diccionario.ts";
import { ENTIDADES_MAPEADAS } from "../../src/server/datos/entidades.ts";
import {
  ESQUEMA_DE_RESUMEN,
  type Hecho,
  type InfoDeServicio,
  resumirHechos,
  validarResumen,
} from "../../src/server/datos/resumen-nucleo.ts";
import { RechazoPorCampos } from "../../src/server/operaciones/operacion.ts";

const rechaza = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e;
  }
  return null;
};

describe("datos.consultar: lista cerrada del diccionario", () => {
  it("un campo fuera de la lista se rechaza (ENTRADA)", () => {
    const e = rechaza(() =>
      validarConsulta(
        { entidad: "facturas", campos: ["numero", "password"] },
        "administrador",
      ),
    );
    expect(e).toBeInstanceOf(RechazoPorCampos);
  });

  it("un campo de filtro o de orden fuera de la lista se rechaza", () => {
    expect(
      rechaza(() =>
        validarConsulta(
          {
            entidad: "facturas",
            filtros: [
              { campo: "x; DROP TABLE", operador: "igual", valor: "a" },
            ],
          },
          "administrador",
        ),
      ),
    ).toBeInstanceOf(RechazoPorCampos);
    expect(
      rechaza(() =>
        validarConsulta(
          {
            entidad: "facturas",
            orden: { campo: "creadoPor", sentido: "asc" },
          },
          "administrador",
        ),
      ),
    ).toBeInstanceOf(RechazoPorCampos);
  });

  it("un operador que el tipo no admite se rechaza", () => {
    // «contiene» no vale para una fecha; «desde» no vale para un texto.
    for (const filtro of [
      { campo: "fecha", operador: "contiene" as const, valor: "2026" },
      { campo: "numero", operador: "desde" as const, valor: "a" },
      { campo: "importe", operador: "igual" as const, valor: "1" },
    ]) {
      expect(
        rechaza(() =>
          validarConsulta(
            { entidad: "facturas", filtros: [filtro] },
            "administrador",
          ),
        ),
      ).toBeInstanceOf(RechazoPorCampos);
    }
  });

  it("un valor que no es del tipo del campo se rechaza", () => {
    expect(
      rechaza(() =>
        validarConsulta(
          {
            entidad: "facturas",
            filtros: [
              { campo: "fecha", operador: "desde", valor: "2026-13-45" },
            ],
          },
          "operador",
        ),
      ),
    ).toBeInstanceOf(RechazoPorCampos);
  });

  it("un pedido válido sale normalizado, con fechas como Date", () => {
    const v = validarConsulta(
      {
        entidad: "facturas",
        campos: ["numero", "fecha"],
        filtros: [{ campo: "fecha", operador: "desde", valor: "2026-01-01" }],
        orden: { campo: "fecha", sentido: "desc" },
      },
      "operador",
    );
    expect(v.campos.map((c) => c.nombre)).toEqual(["numero", "fecha"]);
    expect(v.filtros[0]?.valor).toEqual(new Date("2026-01-01T00:00:00.000Z"));
  });

  it("el diccionario y las consultas de Prisma dicen lo mismo", () => {
    for (const entidad of ENTIDADES) {
      const mapeada = ENTIDADES_MAPEADAS[entidad.nombre];
      expect(mapeada, entidad.nombre).toBeDefined();
      const nombres = entidad.campos.map((c) => c.nombre).sort();
      expect(Object.keys(mapeada?.campos ?? {}).sort(), entidad.nombre).toEqual(
        nombres,
      );
      for (const c of entidad.campos) {
        const m = mapeada?.campos[c.nombre];
        if (c.filtrable) {
          expect(
            m?.ruta !== undefined || m?.donde !== undefined,
            `${entidad.nombre}.${c.nombre} filtrable`,
          ).toBe(true);
        }
        if (c.ordenable) {
          expect(
            m?.ruta,
            `${entidad.nombre}.${c.nombre} ordenable`,
          ).toBeDefined();
        }
      }
    }
  });
});

describe("datos.describir: filtrado por rol", () => {
  const entidades: EntidadDelDiccionario[] = [
    {
      nombre: "publica",
      significa: "x",
      campos: [
        {
          nombre: "a",
          tipo: "texto",
          significa: "x",
          filtrable: true,
          ordenable: true,
        },
        {
          nombre: "secreto",
          tipo: "importe",
          significa: "x",
          filtrable: false,
          ordenable: false,
          soloAdministrador: true,
        },
      ],
    },
    {
      nombre: "solo_admin",
      significa: "x",
      campos: [],
      soloAdministrador: true,
    },
  ];
  const medidas: MedidaDelDiccionario[] = [
    {
      nombre: "facturado",
      definicion: "x",
      valor: "importe",
      dimensiones: ["cliente"],
    },
    {
      nombre: "margen",
      definicion: "x",
      valor: "importe",
      dimensiones: ["cliente"],
      soloAdministrador: true,
    },
  ];

  it("un operador no recibe lo que solo ve un administrador", () => {
    const op = diccionarioPara("operador", { entidades, medidas });
    expect(op.entidades.map((e) => e.nombre)).toEqual(["publica"]);
    expect(op.entidades[0]?.campos.map((c) => c.nombre)).toEqual(["a"]);
    expect(op.medidas.map((m) => m.nombre)).toEqual(["facturado"]);
    const admin = diccionarioPara("administrador", { entidades, medidas });
    expect(admin.entidades.map((e) => e.nombre)).toEqual([
      "publica",
      "solo_admin",
    ]);
    expect(admin.medidas).toHaveLength(2);
  });

  it("lo que no se ve tampoco se puede pedir", () => {
    expect(
      rechaza(() =>
        validarConsulta({ entidad: "solo_admin" }, "operador", entidades),
      ),
    ).toBeInstanceOf(RechazoPorCampos);
    expect(
      rechaza(() =>
        validarConsulta(
          { entidad: "publica", campos: ["secreto"] },
          "operador",
          entidades,
        ),
      ),
    ).toBeInstanceOf(RechazoPorCampos);
    expect(
      rechaza(() =>
        validarResumen(
          ESQUEMA_DE_RESUMEN.parse({
            medida: "margen",
            desde: "2026-01-01",
            hasta: "2026-12-31",
          }),
          "operador",
          medidas,
        ),
      ),
    ).toBeInstanceOf(RechazoPorCampos);
  });

  it("los sueldos y los impuestos no están en el diccionario", () => {
    const texto = JSON.stringify(
      diccionarioPara("administrador"),
    ).toLowerCase();
    expect(texto).not.toContain("sueldo");
    expect(texto).not.toContain("impuesto");
  });
});

describe("CSV seguro", () => {
  it("antepone ' a lo que Excel tomaría por fórmula", () => {
    for (const peligrosa of [
      '=HYPERLINK("http://x","y")',
      "+1+1",
      "-2",
      "@SUM(A1)",
      "\tx",
      "\rx",
    ]) {
      expect(celdaDeTextoSegura(peligrosa)).toBe(`'${peligrosa}`);
    }
    expect(celdaDeTextoSegura("Normal")).toBe("Normal");
  });

  it("sale en UTF-8 con BOM, separado por punto y coma y con la celda escapada", () => {
    const bytes = armarCsv(
      ["a", "b"],
      [[{ texto: '=HYPERLINK("http://x")' }, { numero: "1,50" }]],
    );
    const texto = new TextDecoder().decode(bytes);
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(texto).toContain("a;b\r\n");
    expect(texto).toContain('"\'=HYPERLINK(""http://x"")";1,50');
  });

  it("los importes salen con coma decimal y signo", () => {
    expect(centavosEnDecimal(123456n)).toBe("1234,56");
    expect(centavosEnDecimal(-5n)).toBe("-0,05");
  });
});

describe("datos.resumir", () => {
  const servicios = new Map<string, InfoDeServicio>([
    [
      "s1",
      {
        clienteId: "c1",
        cliente: "Cliente Uno",
        grupo: null,
        tipoId: "t",
        tipo: "T",
        responsableId: "r",
        responsable: "R",
        etapa: "en_ejecucion",
      },
    ],
    [
      "s2",
      {
        clienteId: "c2",
        cliente: "Cliente Dos",
        grupo: "G",
        tipoId: "t",
        tipo: "T",
        responsableId: "r",
        responsable: "R",
        etapa: "cerrado",
      },
    ],
  ]);
  const pesos = (c: bigint) => crearImporte(c, "ARS");
  const hechos: Hecho[] = [
    { fecha: "2026-01-10", servicioId: "s1", importe: pesos(10_000n) },
    { fecha: "2026-01-20", servicioId: "s1", importe: pesos(5_050n) },
    { fecha: "2026-02-01", servicioId: "s2", importe: pesos(7_000n) },
    {
      fecha: "2026-02-02",
      servicioId: "s2",
      importe: crearImporte(900n, "USD"),
    },
    { fecha: "2025-12-31", servicioId: "s1", importe: pesos(99n) },
  ];
  const medida = { valor: "importe" as const };

  it("facturado por cliente: suma en centavos y no mezcla monedas", () => {
    const r = resumirHechos(hechos, servicios, medida, {
      agrupar_por: ["cliente"],
      desde: "2026-01-01",
      hasta: "2026-12-31",
    });
    expect(r.filas).toEqual([
      {
        cliente: "Cliente Dos",
        moneda: "ARS",
        valor: { centavos: "7000", moneda: "ARS" },
      },
      {
        cliente: "Cliente Dos",
        moneda: "USD",
        valor: { centavos: "900", moneda: "USD" },
      },
      {
        cliente: "Cliente Uno",
        moneda: "ARS",
        valor: { centavos: "15050", moneda: "ARS" },
      },
    ]);
    expect(r.totales).toEqual([
      { centavos: "22050", moneda: "ARS" },
      { centavos: "900", moneda: "USD" },
    ]);
  });

  it("una moneda pedida deja afuera la otra, y los filtros de servicio filtran", () => {
    const r = resumirHechos(hechos, servicios, medida, {
      agrupar_por: ["mes"],
      desde: "2026-01-01",
      hasta: "2026-12-31",
      moneda: "ARS",
      filtros: { etapa: "cerrado" },
    });
    expect(r.filas).toEqual([
      {
        mes: "2026-02",
        moneda: "ARS",
        valor: { centavos: "7000", moneda: "ARS" },
      },
    ]);
  });

  it("cuenta servicios cuando el hecho no trae importe", () => {
    const r = resumirHechos(
      [
        { fecha: "2026-03-01", servicioId: "s1", importe: null },
        { fecha: "2026-03-05", servicioId: "s2", importe: null },
      ],
      servicios,
      { valor: "numero" },
      { agrupar_por: ["etapa"], desde: "2026-01-01", hasta: "2026-12-31" },
    );
    expect(r.filas).toEqual([
      { etapa: "cerrado", valor: 1 },
      { etapa: "en_ejecucion", valor: 1 },
    ]);
    expect(r.totales).toEqual([2]);
  });

  it("valida el rango (máximo 5 años) y las dimensiones de la medida", () => {
    const base = {
      medida: "facturado" as const,
      desde: "2020-01-01",
      hasta: "2026-12-31",
    };
    expect(
      rechaza(() => validarResumen(ESQUEMA_DE_RESUMEN.parse(base), "operador")),
    ).toBeInstanceOf(RechazoPorCampos);
    expect(
      rechaza(() =>
        validarResumen(
          ESQUEMA_DE_RESUMEN.parse({
            medida: "cantidad_de_servicios",
            agrupar_por: ["moneda"],
            desde: "2026-01-01",
            hasta: "2026-12-31",
          }),
          "operador",
        ),
      ),
    ).toBeInstanceOf(RechazoPorCampos);
    expect(MEDIDAS.map((m) => m.nombre)).toContain("margen");
  });

  it("el resumen sale a CSV con su moneda", () => {
    const r = resumirHechos(hechos, servicios, medida, {
      agrupar_por: ["cliente"],
      desde: "2026-01-01",
      hasta: "2026-12-31",
      moneda: "ARS",
    });
    const texto = new TextDecoder().decode(csvDeResumen(["cliente"], r.filas));
    expect(texto).toContain("cliente;moneda;valor");
    expect(texto).toContain("Cliente Uno;ARS;150,50");
  });
});
