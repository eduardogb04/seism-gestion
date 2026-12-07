import { describe, expect, it } from "vitest";
import {
  crearImporte,
  type Moneda,
} from "../../src/dominio/compartido/importe.ts";
import { parsearISO } from "../../src/dominio/compartido/reloj.ts";
import {
  type DatosDeProyeccion,
  proyectarCaja,
} from "../../src/dominio/proyeccion/calculo.ts";

const referencia = {
  id: "ficticio",
  concepto: "Servicio de prueba",
  contraparte: "Cliente de prueba",
  enlace: "/servicios/ficticio",
};

function proyectar(
  fecha: string,
  datos: Partial<DatosDeProyeccion> = {},
  moneda: Moneda = "ARS",
) {
  const hoy = parsearISO(`${fecha}T00:00:00.000`);
  if (!hoy.ok) throw new Error(`Fecha de prueba inválida: ${fecha}`);
  return proyectarCaja(hoy.fechaHora, moneda, {
    saldos: [],
    pendientes: [],
    cuotas: [],
    hitos: [],
    recurrentes: [],
    sueldos: null,
    obligaciones: [],
    ...datos,
  });
}

describe("proyección de caja", () => {
  it("corta la primera semana el domingo y termina al cerrar la semana 13", () => {
    const pendientes = [
      "2026-12-06",
      "2026-12-07",
      "2027-02-28",
      "2027-03-01",
    ].map((fecha) => ({
      ...referencia,
      fecha,
      origen: "factura" as const,
      importe: crearImporte(100n, "ARS"),
    }));
    const { semanas } = proyectar("2026-12-02", { pendientes });
    expect(semanas).toHaveLength(13);
    expect(semanas[0]).toMatchObject({
      desde: "2026-12-02",
      hasta: "2026-12-06",
      entradas: 100n,
    });
    expect(semanas[1]).toMatchObject({
      desde: "2026-12-07",
      hasta: "2026-12-13",
      entradas: 100n,
    });
    expect(semanas[12]).toMatchObject({
      hasta: "2027-02-28",
      entradas: 100n,
      saldo: 300n,
    });
    expect(proyectar("2026-12-06").semanas[0]).toMatchObject({
      desde: "2026-12-06",
      hasta: "2026-12-06",
    });
  });

  it("lleva facturas y egresos vencidos a la semana 1 y conserva sus fechas", () => {
    const fecha = "2026-11-30";
    const importe = crearImporte(500n, "ARS");
    const { semanas } = proyectar("2026-12-02", {
      pendientes: [
        { ...referencia, id: "f1", fecha, origen: "factura", importe },
        { ...referencia, id: "e1", fecha, origen: "egreso", importe },
      ],
    });
    expect(semanas[0]?.items).toMatchObject([
      { fecha, marca: "vencida" },
      { fecha, marca: "vencido" },
    ]);
    expect(semanas[0]).toMatchObject({
      entradas: 500n,
      salidas: 500n,
      neto: 0n,
    });
  });

  it("intercala recurrentes mensuales, bimestrales y anuales y omite períodos generados", () => {
    const gasto = {
      ...referencia,
      desde: "2025-12-01",
      hasta: null,
      diaDeVencimiento: 31,
      importe: crearImporte(100n, "ARS"),
      estimado: false,
      generados: [],
    };
    const { semanas } = proyectar("2026-12-07", {
      recurrentes: [
        {
          ...gasto,
          id: "mensual",
          frecuencia: "mensual",
          generados: ["2026-12"],
        },
        { ...gasto, id: "bimestral", frecuencia: "bimestral", estimado: true },
        { ...gasto, id: "anual", frecuencia: "anual" },
      ],
    });
    const items = semanas.flatMap(({ items }) => items);
    expect(items.map(({ id, fecha, marca }) => [id, fecha, marca])).toEqual([
      ["bimestral:2026-12", "2026-12-31", "estimado"],
      ["anual:2026-12", "2026-12-31", null],
      ["mensual:2027-01", "2027-01-31", null],
      ["mensual:2027-02", "2027-02-28", null],
      ["bimestral:2027-02", "2027-02-28", "estimado"],
    ]);
  });

  it("arrastra el saldo negativo y mantiene las monedas separadas", () => {
    const datos = {
      saldos: [crearImporte(200n, "ARS"), crearImporte(700n, "USD")],
      pendientes: [
        {
          ...referencia,
          fecha: "2026-12-07",
          origen: "egreso" as const,
          importe: crearImporte(350n, "ARS"),
        },
      ],
    };
    const ars = proyectar("2026-12-07", datos);
    const usd = proyectar("2026-12-07", datos, "USD");
    expect(ars.saldoHoy).toBe(200n);
    expect(ars.semanas[1]?.saldo).toBe(-150n);
    expect(usd.saldoHoy).toBe(700n);
    expect(usd.semanas[0]).toMatchObject({ saldo: 700n, items: [] });
  });

  it("aplica el porcentaje a la OC vigente y cobra 30 días después del hito", () => {
    const hito = {
      ...referencia,
      fechaEstimada: "2026-12-10",
      cobro: { tipo: "porcentaje" as const, centesimas: 1250 },
      orden: crearImporte(1005n, "USD"),
    };
    const datos = {
      hitos: [hito, { ...hito, id: "sin-fecha", fechaEstimada: null }],
    };
    const { semanas, sinFecha } = proyectar("2026-12-07", datos, "USD");
    expect(semanas.flatMap(({ items }) => items)).toMatchObject([
      {
        fecha: "2027-01-09",
        marca: "hito",
        importe: { centavos: 126n, moneda: "USD" },
      },
    ]);
    expect(sinFecha).toMatchObject([{ id: "sin-fecha" }]);
    expect(proyectar("2026-12-07", datos).sinFecha).toEqual([]);
  });

  it("corre las cuotas por plazo de cobro y usa el día 5 para sueldos sin día habitual", () => {
    const datos = {
      cuotas: [
        {
          ...referencia,
          fecha: "2026-12-31",
          diasDePago: null,
          importe: crearImporte(250n, "ARS"),
        },
      ],
      sueldos: {
        netoCentavos: 100n,
        diaHabitual: null,
        periodosRegistrados: ["2026-11"],
      },
      obligaciones: [
        {
          ...referencia,
          fecha: "2026-12-08",
          importe: null,
          monedaSinImporte: "ARS" as const,
        },
      ],
    };
    const { semanas, sinImporte } = proyectar("2026-12-02", datos);
    const items = semanas.flatMap(({ items }) => items);
    expect(items.map(({ origen, fecha }) => [origen, fecha])).toEqual([
      ["sueldos", "2027-01-05"],
      ["cuota", "2027-01-30"],
      ["sueldos", "2027-02-05"],
    ]);
    expect(sinImporte).toHaveLength(1);
  });
});
