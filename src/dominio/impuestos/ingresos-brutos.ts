/**
 * Ingresos Brutos del mes (B2). Base imponible = neto de las ventas del mes en
 * pesos (las notas de crédito restan). Según la configuración:
 *
 * - **Convenio Multilateral**: base × coeficiente unificado de cada jurisdicción;
 * - **local**: toda la base a una sola jurisdicción.
 *
 * Impuesto = base de la jurisdicción × su alícuota; menos las retenciones
 * sufridas y las percepciones de esa jurisdicción = saldo. El coeficiente va en
 * diezmilésimas (`5230` es 0,5230) y la alícuota en centésimas de punto
 * (`350` es 3,50 %). Si falta alguno de los que se necesitan, no se calcula.
 */

import { redondearMitadLejosDelCero } from "../compartido/importe.ts";

export type RegimenIibb = "convenio_multilateral" | "local";

export interface JurisdiccionConfigurada {
  readonly jurisdiccion: string;
  readonly coeficiente: number | null;
  readonly alicuota: number | null;
}

export interface ConfiguracionImpuestos {
  readonly regimen: RegimenIibb;
  /** Con régimen local, la jurisdicción a la que va toda la base. */
  readonly jurisdiccionLocal: string;
  readonly jurisdicciones: readonly JurisdiccionConfigurada[];
  /** Saldo a favor de IVA con que arranca el primer mes (centavos, cero si no hay). */
  readonly saldoInicialIva: bigint;
  /** Primer mes `aaaa-mm` en que rige ese saldo. */
  readonly saldoDesde: string | null;
}

export const CONFIGURACION_POR_DEFECTO: ConfiguracionImpuestos = {
  regimen: "convenio_multilateral",
  jurisdiccionLocal: "catamarca",
  jurisdicciones: [
    { jurisdiccion: "catamarca", coeficiente: null, alicuota: null },
    { jurisdiccion: "salta", coeficiente: null, alicuota: null },
  ],
  saldoInicialIva: 0n,
  saldoDesde: null,
};

const esEntero = (valor: unknown, maximo: number): valor is number =>
  typeof valor === "number" &&
  Number.isInteger(valor) &&
  valor >= 0 &&
  valor <= maximo;

/** Lo guardado (JSON en `configuracion`) como configuración; lo que no se entiende vuelve al valor por defecto. */
export function leerConfiguracionImpuestos(
  texto: string | null,
): ConfiguracionImpuestos {
  if (texto === null) {
    return CONFIGURACION_POR_DEFECTO;
  }
  try {
    const crudo = JSON.parse(texto) as Record<string, unknown>;
    const lista = Array.isArray(crudo.jurisdicciones)
      ? (crudo.jurisdicciones as Record<string, unknown>[])
      : [];
    const jurisdicciones = lista
      .filter((j) => typeof j.jurisdiccion === "string")
      .map((j) => ({
        jurisdiccion: String(j.jurisdiccion),
        coeficiente: esEntero(j.coeficiente, 10000) ? j.coeficiente : null,
        alicuota: esEntero(j.alicuota, 10000) ? j.alicuota : null,
      }));
    const desde =
      typeof crudo.saldoDesde === "string" &&
      /^\d{4}-(0[1-9]|1[0-2])$/.test(crudo.saldoDesde)
        ? crudo.saldoDesde
        : null;
    return {
      regimen: crudo.regimen === "local" ? "local" : "convenio_multilateral",
      jurisdiccionLocal:
        typeof crudo.jurisdiccionLocal === "string"
          ? crudo.jurisdiccionLocal
          : "catamarca",
      jurisdicciones,
      saldoInicialIva:
        typeof crudo.saldoInicialIva === "string" &&
        /^\d{1,15}$/.test(crudo.saldoInicialIva)
          ? BigInt(crudo.saldoInicialIva)
          : 0n,
      saldoDesde: desde,
    };
  } catch {
    return CONFIGURACION_POR_DEFECTO;
  }
}

export function escribirConfiguracionImpuestos(
  config: ConfiguracionImpuestos,
): string {
  return JSON.stringify({
    ...config,
    saldoInicialIva: config.saldoInicialIva.toString(),
  });
}

/** Retención o percepción de IIBB ya en pesos. */
export interface MovimientoIibb {
  readonly jurisdiccion: string | null;
  readonly centavos: bigint;
}

export interface FilaDeIibb {
  readonly jurisdiccion: string | null;
  /** `null` mientras falte configuración. */
  readonly base: bigint | null;
  readonly coeficiente: number | null;
  readonly alicuota: number | null;
  readonly impuesto: bigint | null;
  readonly retenciones: bigint;
  readonly percepciones: bigint;
  readonly saldo: bigint | null;
  /** La jurisdicción no está en la configuración (llegó una retención de otra). */
  readonly sinConfigurar: boolean;
}

export interface ResultadoDeIibb {
  readonly regimen: RegimenIibb;
  readonly baseTotal: bigint;
  readonly filas: readonly FilaDeIibb[];
  /** Qué falta cargar para calcular (vacío: se calculó). */
  readonly faltantes: readonly string[];
  /** Los coeficientes de Convenio no suman 1 (diezmilésimas en la suma), si pasa. */
  readonly sumaDeCoeficientes: number | null;
}

const suma = (movs: readonly MovimientoIibb[], j: string | null): bigint =>
  movs.filter((m) => m.jurisdiccion === j).reduce((s, m) => s + m.centavos, 0n);

export function calcularIibb(
  config: ConfiguracionImpuestos,
  baseTotal: bigint,
  retenciones: readonly MovimientoIibb[],
  percepciones: readonly MovimientoIibb[],
): ResultadoDeIibb {
  const local = config.regimen === "local";
  const faltantes: string[] = [];
  const participan = local
    ? config.jurisdicciones.filter(
        (j) => j.jurisdiccion === config.jurisdiccionLocal,
      )
    : config.jurisdicciones;
  if (local && participan.length === 0) {
    faltantes.push(`${config.jurisdiccionLocal}: falta cargar la jurisdicción`);
  }
  for (const j of participan) {
    if (j.alicuota === null) {
      faltantes.push(`${j.jurisdiccion}: falta la alícuota`);
    }
    if (!local && j.coeficiente === null) {
      faltantes.push(`${j.jurisdiccion}: falta el coeficiente`);
    }
  }
  const calculable = faltantes.length === 0;
  const filas: FilaDeIibb[] = participan.map((j) => {
    const base = calculable
      ? local
        ? baseTotal
        : redondearMitadLejosDelCero(
            baseTotal * BigInt(j.coeficiente ?? 0),
            10000n,
          )
      : null;
    const impuesto =
      base === null
        ? null
        : redondearMitadLejosDelCero(base * BigInt(j.alicuota ?? 0), 10000n);
    const ret = suma(retenciones, j.jurisdiccion);
    const per = suma(percepciones, j.jurisdiccion);
    return {
      jurisdiccion: j.jurisdiccion,
      base,
      coeficiente: local ? null : j.coeficiente,
      alicuota: j.alicuota,
      impuesto,
      retenciones: ret,
      percepciones: per,
      saldo: impuesto === null ? null : impuesto - ret - per,
      sinConfigurar: false,
    };
  });
  const conocidas = new Set(participan.map((j) => j.jurisdiccion));
  const otras = new Set<string | null>();
  for (const m of [...retenciones, ...percepciones]) {
    if (m.jurisdiccion === null || !conocidas.has(m.jurisdiccion)) {
      otras.add(m.jurisdiccion);
    }
  }
  for (const j of otras) {
    const ret = suma(retenciones, j);
    const per = suma(percepciones, j);
    filas.push({
      jurisdiccion: j,
      base: calculable ? 0n : null,
      coeficiente: null,
      alicuota: null,
      impuesto: calculable ? 0n : null,
      retenciones: ret,
      percepciones: per,
      saldo: calculable ? -ret - per : null,
      sinConfigurar: true,
    });
  }
  const sumaDeCoeficientes = local
    ? null
    : participan.reduce((s, j) => s + (j.coeficiente ?? 0), 0);
  return {
    regimen: config.regimen,
    baseTotal,
    filas,
    faltantes,
    sumaDeCoeficientes:
      sumaDeCoeficientes !== null && sumaDeCoeficientes !== 10000
        ? sumaDeCoeficientes
        : null,
  };
}
