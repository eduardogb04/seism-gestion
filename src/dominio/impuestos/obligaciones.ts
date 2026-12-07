export const TIPOS_DE_OBLIGACION = [
  "iva",
  "iibb",
  "f931",
  "ganancias_anticipo",
  "ganancias_ddjj",
  "autonomos",
  "otra",
] as const;

export const PERIODICIDADES = ["mensual", "anual"] as const;
export type Periodicidad = (typeof PERIODICIDADES)[number];

type ReglaDeVencimiento = {
  readonly activa: boolean;
  readonly periodicidad: string;
  readonly dia: number | null;
  readonly mesAnual: number | null;
};

const dos = (n: number) => String(n).padStart(2, "0");
const periodoDe = (anio: number, mes: number) =>
  `${String(anio).padStart(4, "0")}-${dos(mes)}`;

export function periodosDelAnio(anio: number, periodicidad: string): string[] {
  return periodicidad === "anual"
    ? [periodoDe(anio, 12)]
    : Array.from({ length: 12 }, (_, i) => periodoDe(anio, i + 1));
}

export function vencimientoPorDefecto(
  { activa, periodicidad, dia, mesAnual }: ReglaDeVencimiento,
  periodo: string,
): string | null {
  if (!activa || dia === null) return null;
  const anio = Number(periodo.slice(0, 4));
  const mes = Number(periodo.slice(5));
  if (periodicidad === "anual" && (mes !== 12 || mesAnual === null))
    return null;

  const anioDeVencimiento = mes === 12 ? anio + 1 : anio;
  const mesDeVencimiento =
    periodicidad === "anual" ? (mesAnual ?? 1) : (mes % 12) + 1;
  const bisiesto =
    anioDeVencimiento % 4 === 0 &&
    (anioDeVencimiento % 100 !== 0 || anioDeVencimiento % 400 === 0);
  const dias = [31, bisiesto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return `${periodoDe(anioDeVencimiento, mesDeVencimiento)}-${dos(Math.min(dia, dias[mesDeVencimiento - 1] ?? 31))}`;
}

export function importeSugerido(
  tipo: string,
  iva: bigint,
  saldosIibb: readonly (bigint | null)[],
): { readonly centavos: bigint; readonly moneda: "ARS" } | null {
  if (tipo === "iva" && iva > 0n) return { centavos: iva, moneda: "ARS" };
  if (
    tipo !== "iibb" ||
    saldosIibb.length === 0 ||
    saldosIibb.some((s) => s === null)
  )
    return null;
  const centavos = saldosIibb.reduce<bigint>(
    (suma, saldo) => suma + (saldo ?? 0n),
    0n,
  );
  return { centavos, moneda: "ARS" };
}

export function enlaceDeVencimiento(id: string, periodo: string): string {
  return `/impuestos/obligaciones?anio=${periodo.slice(0, 4)}&vencimiento=${id}`;
}
