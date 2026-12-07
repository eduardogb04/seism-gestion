import { expect, it } from "vitest";
import { resumirSemanas } from "../../src/dominio/bancos/cash-flow.ts";

const rango = { desde: "2028-02-24", hasta: "2028-03-11" };
const asiento = (fecha: string, centavos: bigint) => ({
  id: fecha,
  cuentaId: "cuenta-ficticia",
  fecha,
  centavos,
});

it("agrupa en tramos de siete días desde el inicio y recorta el último", () => {
  const asientos = [
    asiento("2028-02-23", 500n),
    asiento("2028-02-29", 400n),
    asiento("2028-03-02", -300n),
    asiento("2028-03-11", 800n),
  ];
  expect(
    resumirSemanas(rango, asientos, [
      { inicial: { fecha: "2028-02-23", centavos: 1000n }, asientos },
    ]),
  ).toEqual([
    {
      desde: "2028-02-24",
      cierre: "2028-03-01",
      entradas: 400n,
      salidas: 0n,
      saldo: 1400n,
    },
    {
      desde: "2028-03-02",
      cierre: "2028-03-08",
      entradas: 0n,
      salidas: 300n,
      saldo: 1100n,
    },
    {
      desde: "2028-03-09",
      cierre: "2028-03-10",
      entradas: 0n,
      salidas: 0n,
      saldo: 1100n,
    },
  ]);
});

it("muestra el saldo total recién cuando se conoce el de todas las cuentas", () => {
  const asientoDeOtraCuenta = asiento("2028-03-02", 400n);
  const semanas = resumirSemanas(
    rango,
    [],
    [
      {
        inicial: { fecha: "2028-02-23", centavos: 1000n },
        asientos: [asiento("2028-03-02", -400n)],
      },
      {
        inicial: { fecha: "2028-03-02", centavos: 700n },
        asientos: [asientoDeOtraCuenta],
      },
    ],
  );
  expect(semanas.map((s) => s.saldo)).toEqual([null, 1300n, 1300n]);
  expect(semanas.map((s) => [s.entradas, s.salidas])).toEqual([
    [0n, 0n],
    [0n, 0n],
    [0n, 0n],
  ]);
});
