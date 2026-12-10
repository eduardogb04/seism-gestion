import { expect, it } from "vitest";
import {
  estadoDeCheque,
  venceParaDepositar,
} from "../../src/dominio/bancos/cheques.ts";

const base = {
  direccion: "recibido",
  pagoId: null,
  depositoId: null,
  rechazadoEn: null,
  pagoVigente: false,
  depositoVigente: false,
  entradaConciliada: false,
  salidaConciliada: false,
} as const;

it("deriva los estados del cheque recibido", () => {
  expect(estadoDeCheque(base)).toBe("en_cartera");
  expect(estadoDeCheque({ ...base, pagoId: "p" })).toBe("en_cartera");
  expect(estadoDeCheque({ ...base, pagoId: "p", pagoVigente: true })).toBe(
    "endosado",
  );
  expect(estadoDeCheque({ ...base, depositoId: "d" })).toBe("en_cartera");
  const depositado = { ...base, depositoId: "d", depositoVigente: true };
  expect(estadoDeCheque(depositado)).toBe("depositado");
  expect(estadoDeCheque({ ...depositado, entradaConciliada: true })).toBe(
    "acreditado",
  );
  expect(estadoDeCheque({ ...depositado, rechazadoEn: "2026-12-14" })).toBe(
    "rechazado",
  );
});

it("deriva los estados del cheque emitido", () => {
  const emitido = { ...base, direccion: "emitido", pagoId: "p" } as const;
  expect(estadoDeCheque(emitido)).toBe("anulado");
  expect(estadoDeCheque({ ...emitido, pagoVigente: true })).toBe("a_debitar");
  expect(
    estadoDeCheque({ ...emitido, pagoVigente: true, salidaConciliada: true }),
  ).toBe("debitado");
});

it("avisa desde cinco días antes del vencimiento y después de vencido", () => {
  expect(venceParaDepositar("2026-11-01", "2026-11-25")).toBe(false);
  expect(venceParaDepositar("2026-11-01", "2026-11-26")).toBe(true);
  expect(venceParaDepositar("2026-11-01", "2026-12-02")).toBe(true);
});
