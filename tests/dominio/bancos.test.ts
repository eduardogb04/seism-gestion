import { describe, expect, it } from "vitest";
import {
  grupoValido,
  proponerConciliaciones,
} from "../../src/dominio/bancos/conciliacion.ts";
import {
  adivinarMapeo,
  huellaDe,
  leerCsv,
  leerExtracto,
  parsearFecha,
  parsearImporteBancario,
  posiblesRepetidas,
} from "../../src/dominio/bancos/extracto.ts";
import {
  armarLibro,
  centavosDeCobro,
  saldoAFecha,
} from "../../src/dominio/bancos/libro.ts";

const registro = (
  id: string,
  centavos: bigint,
  fecha = "2026-12-02",
  cuentaId = "c",
) => ({ id, centavos, fecha, cuentaId });

describe("libro de cuenta", () => {
  it("parte del cierre conocido y arrastra el saldo al período", () => {
    const inicial = { fecha: "2026-12-01", centavos: -200n };
    const hechos = [
      registro("b", -500n, "2026-12-03"),
      registro("a", 1000n),
      registro("viejo", 99n, "2026-12-01"),
    ];
    expect(saldoAFecha(inicial, hechos, "2026-11-30")).toBeNull();
    expect(saldoAFecha(inicial, hechos, "2026-12-01")).toBe(-200n);
    expect(saldoAFecha(inicial, hechos, "2026-12-03")).toBe(300n);
    expect(
      armarLibro(inicial, hechos, {
        desde: "2026-12-03",
        hasta: "2027-01-01",
      }).map((fila) => [fila.id, fila.saldo]),
    ).toEqual([["b", 300n]]);
    expect(
      armarLibro(null, hechos, { desde: "2026-12-03", hasta: "2027-01-01" })[0]
        ?.saldo,
    ).toBeNull();
  });
});

describe("extractos", () => {
  it("interpreta separadores explícitos e importes negativos", () => {
    expect(parsearImporteBancario("1.234,56", ",")).toBe(123456n);
    expect(parsearImporteBancario("1,234.56", ".")).toBe(123456n);
    expect(parsearImporteBancario("1.234,56", ".")).toBeNull();
    expect(parsearImporteBancario("1.234", ",")).toBe(123400n);
    expect(parsearImporteBancario("(1.234,56)", ",")).toBe(-123456n);
    expect(parsearImporteBancario("-1,234.56", ".")).toBe(-123456n);
    expect(parsearImporteBancario("1,000.001", ".")).toBeNull();
  });

  it("lee fechas de calendario y números seriales de Excel", () => {
    expect(parsearFecha("07/12/2026")).toBe("2026-12-07");
    expect(parsearFecha("2026-12-07")).toBe("2026-12-07");
    expect(parsearFecha("46023")).toBe("2026-01-01");
    expect(parsearFecha("60")).toBeNull();
    expect(parsearFecha("29/02/2026")).toBeNull();
    expect(parsearFecha("2026-02-29")).toBeNull();
  });

  it("detecta encabezados y lee CSV con BOM, comillas, deducción de separador y saltos", () => {
    const filas = leerCsv(
      '\uFEFFReporte\r\nFecha;Concepto;Débito;Crédito;Saldo;Comprobante\r\n01/12/2026;"Comisión; ""mes""\r\nprevio";"1.234,56";;100,00;AC\r\nTotales;;;;;',
    );
    expect(filas?.[2]?.[1]).toBe('Comisión; "mes"\nprevio');
    if (filas === null) throw new Error("CSV inválido");
    const mapeo = adivinarMapeo(filas, ",");
    expect(mapeo).toEqual({
      saltar: 1,
      fecha: 0,
      descripcion: 1,
      importe: null,
      debito: 2,
      credito: 3,
      saldo: 4,
      referencia: 5,
      decimal: ",",
    });
    expect(leerExtracto(filas, mapeo)).toEqual({
      saltadas: 2,
      errores: [],
      lineas: [
        {
          fila: 3,
          fecha: "2026-12-01",
          descripcion: 'Comisión; "mes"\nprevio',
          centavos: -123456n,
          saldo: 10000n,
          referencia: "AC",
        },
      ],
    });
    expect(
      leerCsv('Fecha,Concepto,Importe\n2026-12-01,"A, B",-2')?.[1],
    ).toEqual(["2026-12-01", "A, B", "-2"]);
    expect(leerCsv('Fecha,Concepto\n01/12/2026,"sin cerrar')).toBeNull();
  });

  it("encuentra repetidas por huella o referencia, también dentro del lote", () => {
    const primera = {
      ...registro("1", 100n),
      descripcion: " Depósito   Único ",
      referencia: "Ref-1",
    };
    const segunda = {
      ...primera,
      descripcion: "depósito único",
      referencia: null,
    };
    expect(huellaDe(primera)).toBe(huellaDe(segunda));
    expect(huellaDe(primera)).not.toBe(huellaDe({ ...primera, centavos: 90n }));
    expect(
      posiblesRepetidas(
        [
          { ...primera, centavos: 90n },
          segunda,
          { ...segunda, fecha: "2026-12-20" },
          { ...segunda, fecha: "2026-12-20" },
        ],
        [primera],
      ),
    ).toEqual([true, true, false, true]);
  });
});

describe("conciliación", () => {
  it("propone coincidencias únicas en los dos sentidos dentro de cinco días", () => {
    const linea = registro("l", 1000n);
    const a = registro("a", 1000n, "2026-12-07");
    expect(
      proponerConciliaciones(
        [linea],
        [
          a,
          registro("b", 1000n, "2026-12-08"),
          registro("otra", 1000n, "2026-12-02", "otra"),
          registro("salida", -1000n),
        ],
      ),
    ).toEqual([{ lineaId: "l", registroId: "a" }]);
    expect(proponerConciliaciones([linea], [a, registro("b", 1000n)])).toEqual(
      [],
    );
    expect(
      proponerConciliaciones([linea, registro("otra-línea", 1000n)], [a]),
    ).toEqual([]);
  });

  it("concilia un depósito contra dos cobros por sus entradas netas", () => {
    const deposito = registro("l", 1000n);
    const conRetencion = {
      importeCentavos: 650n,
      retencionCentavos: 50n,
      entradaCentavos: 600n,
    };
    const a = registro("a", centavosDeCobro(conRetencion));
    const b = registro("b", 400n);
    expect(grupoValido("c", [deposito], [a, b])).toBe(true);
    expect(
      grupoValido("c", [registro("l", 600n), registro("m", 400n)], [a, b]),
    ).toBe(true);
    expect(grupoValido("c", [deposito], [a])).toBe(false);
    expect(grupoValido("c", [], [])).toBe(false);
    expect(proponerConciliaciones([registro("l", 600n)], [a])).toEqual([
      { lineaId: "l", registroId: "a" },
    ]);
  });
});
