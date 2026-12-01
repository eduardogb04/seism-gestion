/**
 * Piezas que comparten «Mis reportes» y Configuración → Reportes (R16): el
 * chip de estado y las fechas, siempre en hora de Argentina.
 */

import {
  type EstadoDeReporte,
  ETIQUETA_DE_ESTADO,
  ETIQUETA_DE_TIPO,
  type TipoDeReporte,
} from "../../casos-uso/reportes/reportes.ts";
import { cn } from "../_ui/cn.ts";

const COLOR_DE_ESTADO: Readonly<Record<EstadoDeReporte, string>> = {
  nuevo: "bg-acento-suave text-acento",
  visto: "bg-superficie-3 text-texto-2",
  en_curso: "bg-aviso-suave text-aviso",
  resuelto: "bg-exito-suave text-exito",
  descartado: "bg-superficie-3 text-texto-3",
};

export function ChipDeEstado({ estado }: { readonly estado: EstadoDeReporte }) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        COLOR_DE_ESTADO[estado],
      )}
    >
      {ETIQUETA_DE_ESTADO[estado]}
    </span>
  );
}

export function EtiquetaDeTipo({ tipo }: { readonly tipo: TipoDeReporte }) {
  return <span>{ETIQUETA_DE_TIPO[tipo]}</span>;
}

/** `01/12/2026 14:35`, en hora de Argentina. */
export function fechaYHora(fecha: Date): string {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(fecha);
}

/** Las primeras palabras de un texto, en una línea. */
export function primerasPalabras(texto: string, largo = 90): string {
  const plano = texto.replace(/\s+/g, " ").trim();
  return plano.length <= largo ? plano : `${plano.slice(0, largo).trimEnd()}…`;
}
