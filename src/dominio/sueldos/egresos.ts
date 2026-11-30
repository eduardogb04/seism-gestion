/**
 * Sueldos (R13): los egresos agregados que genera una liquidación registrada.
 * Son dos, sin nombres de personas (Egresos lo ven los operadores): el total
 * de netos y, si hay, las cargas sociales. Texto `aaaa-mm-dd` / `aaaa-mm`.
 */

import {
  nombreDelPeriodo,
  ultimoDiaDelMes,
} from "../gastos-recurrentes/periodos.ts";

export type TipoDeLiquidacion = "mensual" | "sac";

export type EntradaDeEgresos = {
  readonly periodo: string;
  readonly tipo: TipoDeLiquidacion;
  readonly netosCentavos: readonly bigint[];
  readonly cargasCentavos: bigint | null;
  readonly vencimientoCargas: string | null;
  readonly fechaPago: string | null;
};

export type EgresoArmado = {
  readonly concepto: string;
  readonly importeCentavos: bigint;
  readonly fecha: string;
  readonly vencimiento: string | null;
};

export type EgresosDeLiquidacion = {
  readonly sueldos: EgresoArmado | null;
  readonly cargas: EgresoArmado | null;
};

/** El último día del período `aaaa-mm`. */
export function ultimoDiaDelPeriodo(periodo: string): string {
  const [anio = 0, mes = 1] = periodo.split("-").map(Number);
  return `${periodo}-${String(ultimoDiaDelMes(anio, mes)).padStart(2, "0")}`;
}

/** «Sueldos noviembre 2026» o «SAC primer semestre 2026». */
export function conceptoDeSueldos(
  periodo: string,
  tipo: TipoDeLiquidacion,
): string {
  if (tipo === "mensual") {
    return `Sueldos ${nombreDelPeriodo(periodo)}`;
  }
  const [anio = "", mes = "1"] = periodo.split("-");
  const semestre = Number(mes) <= 6 ? "primer" : "segundo";
  return `SAC ${semestre} semestre ${anio}`;
}

export function armarEgresos(entrada: EntradaDeEgresos): EgresosDeLiquidacion {
  const { periodo, tipo, cargasCentavos } = entrada;
  const fin = ultimoDiaDelPeriodo(periodo);
  const total = entrada.netosCentavos.reduce((suma, neto) => suma + neto, 0n);
  const diaDePago = entrada.fechaPago ?? fin;
  return {
    sueldos:
      total > 0n
        ? {
            concepto: conceptoDeSueldos(periodo, tipo),
            importeCentavos: total,
            fecha: diaDePago,
            vencimiento: diaDePago,
          }
        : null,
    cargas:
      cargasCentavos !== null && cargasCentavos > 0n
        ? {
            concepto: `Cargas sociales ${nombreDelPeriodo(periodo)}`,
            importeCentavos: cargasCentavos,
            fecha: fin,
            vencimiento: entrada.vencimientoCargas,
          }
        : null,
  };
}
