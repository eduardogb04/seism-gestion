/**
 * El período de los listados: de un mes a otro, ambos inclusive, escrito
 * `AAAA-MM` en la dirección (`?desde=2026-09&hasta=2026-11`). Todo es
 * aritmética de meses enteros; "hoy" lo trae quien llama (el reloj inyectado).
 */

/** Un período: primer y último mes, `AAAA-MM`, con `desde <= hasta`. */
export type Periodo = { readonly desde: string; readonly hasta: string };

/** Lo más largo que se puede mirar de una vez. */
export const MESES_MAXIMOS_DE_PERIODO = 36;

export const PRESETS_DE_PERIODO = [
  "este-mes",
  "mes-anterior",
  "ultimos-3-meses",
  "este-anio",
  "anio-anterior",
] as const;

export type PresetDePeriodo = (typeof PRESETS_DE_PERIODO)[number];

export const ETIQUETA_DE_PRESET: Readonly<Record<PresetDePeriodo, string>> = {
  "este-mes": "Este mes",
  "mes-anterior": "Mes anterior",
  "ultimos-3-meses": "Últimos 3 meses",
  "este-anio": "Este año",
  "anio-anterior": "Año anterior",
};

const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const FORMATO = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** Los meses desde el año 0, para restar y comparar meses. */
function ordinal(mes: string): number | null {
  const partes = FORMATO.exec(mes);
  if (partes === null) {
    return null;
  }
  const anio = Number.parseInt(partes[1] ?? "", 10);
  if (anio < 1) {
    return null;
  }
  return anio * 12 + Number.parseInt(partes[2] ?? "", 10) - 1;
}

function deOrdinal(valor: number): string {
  const anio = Math.floor(valor / 12);
  const mes = valor - anio * 12 + 1;
  return `${`${anio}`.padStart(4, "0")}-${`${mes}`.padStart(2, "0")}`;
}

/** ¿Es `AAAA-MM`, con un mes que existe? */
export function esMes(texto: unknown): texto is string {
  return typeof texto === "string" && ordinal(texto) !== null;
}

/** El mes de `hoy` (`AAAA-MM`) y el desplazamiento en meses. */
function mesDe(hoy: string, desplazamiento = 0): string {
  const base = ordinal(hoy);
  // `hoy` sale del reloj: si no fuera un mes, el cálculo da un mes sin sentido en vez de caerse.
  return deOrdinal((base ?? 0) + desplazamiento);
}

/** El período de un atajo, según el mes de `hoy` (`AAAA-MM`). */
export function periodoDePreset(preset: PresetDePeriodo, hoy: string): Periodo {
  const anio = hoy.slice(0, 4);
  const anioAnterior = `${`${Number.parseInt(anio, 10) - 1}`.padStart(4, "0")}`;
  switch (preset) {
    case "este-mes":
      return { desde: hoy, hasta: hoy };
    case "mes-anterior":
      return { desde: mesDe(hoy, -1), hasta: mesDe(hoy, -1) };
    case "ultimos-3-meses":
      return { desde: mesDe(hoy, -2), hasta: hoy };
    case "este-anio":
      return { desde: `${anio}-01`, hasta: `${anio}-12` };
    case "anio-anterior":
      return { desde: `${anioAnterior}-01`, hasta: `${anioAnterior}-12` };
  }
}

/** El atajo que coincide con el período, si hay uno. */
export function presetDe(
  periodo: Periodo,
  hoy: string,
): PresetDePeriodo | null {
  return (
    PRESETS_DE_PERIODO.find((preset) => {
      const p = periodoDePreset(preset, hoy);
      return p.desde === periodo.desde && p.hasta === periodo.hasta;
    }) ?? null
  );
}

/** Cantidad de meses del período, ambos extremos incluidos. */
export function mesesDelPeriodo(periodo: Periodo): number {
  const desde = ordinal(periodo.desde);
  const hasta = ordinal(periodo.hasta);
  return desde === null || hasta === null ? 0 : hasta - desde + 1;
}

/** Ordena los extremos: si el segundo toque fue anterior al primero, se invierten. */
export function ordenarPeriodo(a: string, b: string): Periodo {
  return a <= b ? { desde: a, hasta: b } : { desde: b, hasta: a };
}

export type PeriodoLeido = {
  readonly periodo: Periodo;
  /** Lo pedido no servía (formato, orden o más de 36 meses): se usó el período por defecto. */
  readonly invalido: boolean;
};

/**
 * El período de la dirección. `desde` y `hasta` (`AAAA-MM`); si solo viene uno,
 * es ese mes; `mes` (los enlaces viejos del inicio) es desde = hasta. Con
 * extremos invertidos se ordenan; si no sirve, vale `porDefecto`.
 */
export function leerPeriodo(
  parametros: {
    readonly desde?: unknown;
    readonly hasta?: unknown;
    readonly mes?: unknown;
  },
  porDefecto: Periodo,
): PeriodoLeido {
  const { desde, hasta, mes } = parametros;
  const pedido = (valor: unknown) =>
    typeof valor === "string" && valor !== "" ? valor : null;
  const a = pedido(desde) ?? pedido(hasta) ?? pedido(mes);
  if (a === null) {
    return { periodo: porDefecto, invalido: false };
  }
  const b = pedido(hasta) ?? pedido(desde) ?? a;
  if (!esMes(a) || !esMes(b)) {
    return { periodo: porDefecto, invalido: true };
  }
  const periodo = ordenarPeriodo(a, b);
  if (mesesDelPeriodo(periodo) > MESES_MAXIMOS_DE_PERIODO) {
    return { periodo: porDefecto, invalido: true };
  }
  return { periodo, invalido: false };
}

/** El tramo de días `[desde, hasta)` en `AAAA-MM-DD`: el último excluido. */
export function rangoDelPeriodo(periodo: Periodo): {
  readonly desde: string;
  readonly hasta: string;
} {
  const siguiente = mesDe(periodo.hasta, 1);
  return { desde: `${periodo.desde}-01`, hasta: `${siguiente}-01` };
}

/** El mes que sigue a `mes` (`AAAA-MM`). */
export function mesSiguiente(mes: string): string {
  return mesDe(mes, 1);
}

function nombreDe(mes: string): {
  readonly nombre: string;
  readonly anio: string;
} {
  return {
    nombre: MESES[Number.parseInt(mes.slice(5, 7), 10) - 1] ?? "",
    anio: mes.slice(0, 4),
  };
}

/** `Septiembre a noviembre de 2026`, `Octubre de 2026`, `Octubre de 2026 a marzo de 2027`. */
export function textoDelPeriodo(periodo: Periodo): string {
  const d = nombreDe(periodo.desde);
  const h = nombreDe(periodo.hasta);
  const mayuscula = (texto: string) =>
    texto.charAt(0).toUpperCase() + texto.slice(1);
  if (periodo.desde === periodo.hasta) {
    return mayuscula(`${d.nombre} de ${d.anio}`);
  }
  if (d.anio === h.anio) {
    if (periodo.desde.endsWith("-01") && periodo.hasta.endsWith("-12")) {
      return `Todo ${d.anio}`;
    }
    return mayuscula(`${d.nombre} a ${h.nombre} de ${d.anio}`);
  }
  return mayuscula(`${d.nombre} de ${d.anio} a ${h.nombre} de ${h.anio}`);
}

/** Las iniciales de los meses para la grilla del selector. */
export const MESES_CORTOS = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
] as const;
