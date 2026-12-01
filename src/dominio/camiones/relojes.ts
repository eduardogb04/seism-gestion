import { catalogo } from "../compartido/errores/catalogo.ts";
import { nuevoError } from "../compartido/errores/error-sistema.ts";
import {
  diferenciaEnDias,
  parsearISO,
  ultimoDiaDelMes,
} from "../compartido/reloj.ts";

/**
 * Los cuatro relojes de inspección de un camión (R11, SYSTEM_SPEC §7.2): cada
 * tipo vence un plazo fijo después del día en que se hizo. Los días se manejan
 * como `aaaa-mm-dd`, que se comparan como texto.
 */

export const TIPOS_DE_INSPECCION = [
  "visual_externa",
  "visual_interna",
  "estanqueidad",
  "espesores",
] as const;

export type TipoDeInspeccion = (typeof TIPOS_DE_INSPECCION)[number];

export const ETIQUETAS_DE_INSPECCION: Readonly<
  Record<TipoDeInspeccion, string>
> = {
  visual_externa: "Visual externa",
  visual_interna: "Visual interna",
  estanqueidad: "Estanqueidad",
  espesores: "Espesores",
};

/** Las etiquetas cortas de los chips del servicio. */
export const ETIQUETAS_CORTAS_DE_INSPECCION: Readonly<
  Record<TipoDeInspeccion, string>
> = {
  visual_externa: "Ext.",
  visual_interna: "Int.",
  estanqueidad: "Estanq.",
  espesores: "Espes.",
};

export const PLAZO_ANIOS: Readonly<Record<TipoDeInspeccion, number>> = {
  visual_externa: 1,
  visual_interna: 2,
  estanqueidad: 5,
  espesores: 5,
};

/** Los días de aviso por defecto de un reloj. */
export const DIAS_DE_AVISO_DE_RELOJ = 30;

export type EstadoDeReloj = "sin_dato" | "vigente" | "por_vencer" | "vencido";

export function esTipoDeInspeccion(texto: string): texto is TipoDeInspeccion {
  return (TIPOS_DE_INSPECCION as readonly string[]).includes(texto);
}

/** El día en que vence una inspección de `tipo` hecha el día `fecha`; el 29/02 cae el 28/02 si el año de llegada no es bisiesto. */
export function vencimientoDe(tipo: TipoDeInspeccion, fecha: string): string {
  const [anio = 0, mes = 1, dia = 1] = fecha.split("-").map(Number);
  const llegada = anio + PLAZO_ANIOS[tipo];
  const ultimo = ultimoDiaDelMes(llegada, mes);
  return [
    String(llegada).padStart(4, "0"),
    String(mes).padStart(2, "0"),
    String(Math.min(dia, ultimo)).padStart(2, "0"),
  ].join("-");
}

function dia(texto: string) {
  const parseado = parsearISO(`${texto}T00:00:00.000`);
  if (!parseado.ok) {
    throw nuevoError(catalogo.INF_0001, { motivo: parseado.mensaje });
  }
  return parseado.fechaHora;
}

/** Los días de `hoy` a `fecha`; negativo si ya pasó. */
export function diasHastaDia(hoy: string, fecha: string): number {
  return diferenciaEnDias(dia(fecha), dia(hoy));
}

/** Vencido si `vence` es anterior a hoy; por vencer si falta `diasDeAviso` o menos. */
export function estadoDeReloj(
  vence: string | null,
  hoy: string,
  diasDeAviso: number,
): EstadoDeReloj {
  if (vence === null) {
    return "sin_dato";
  }
  const faltan = diasHastaDia(hoy, vence);
  if (faltan < 0) {
    return "vencido";
  }
  return faltan <= diasDeAviso ? "por_vencer" : "vigente";
}

export type Reloj = {
  readonly tipo: TipoDeInspeccion;
  /** La fecha de la última inspección de ese tipo; `null` si no hay ninguna. */
  readonly ultima: string | null;
  readonly vence: string | null;
  readonly estado: EstadoDeReloj;
};

/** Los cuatro relojes de un camión: la inspección de cada tipo con fecha mayor. */
export function relojesDe(
  inspecciones: readonly { readonly tipo: string; readonly fecha: string }[],
  hoy: string,
  diasDeAviso: number = DIAS_DE_AVISO_DE_RELOJ,
): readonly Reloj[] {
  return TIPOS_DE_INSPECCION.map((tipo) => {
    const ultima = inspecciones
      .filter((i) => i.tipo === tipo)
      .reduce<string | null>(
        (mayor, { fecha }) => (mayor === null || fecha > mayor ? fecha : mayor),
        null,
      );
    const vence = ultima === null ? null : vencimientoDe(tipo, ultima);
    return {
      tipo,
      ultima,
      vence,
      estado: estadoDeReloj(vence, hoy, diasDeAviso),
    };
  });
}
