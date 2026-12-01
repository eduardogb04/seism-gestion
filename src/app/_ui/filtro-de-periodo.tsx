"use client";

/**
 * El filtro de período de los listados (F1): atajos (este mes, mes anterior…)
 * y «Elegir…», un selector propio de meses (año con flechas y grilla 4×3: el
 * primer toque es el mes desde y el segundo el mes hasta). Escribe
 * `?desde=AAAA-MM&hasta=AAAA-MM` en la dirección, conserva los demás
 * parámetros y vuelve a la primera página.
 */

import { CalendarRange, ChevronLeft, ChevronRight } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation.js";
import { type ReactNode, useId, useRef, useState } from "react";
import {
  ETIQUETA_DE_PRESET,
  MESES_CORTOS,
  MESES_MAXIMOS_DE_PERIODO,
  mesesDelPeriodo,
  ordenarPeriodo,
  type Periodo,
  PRESETS_DE_PERIODO,
  periodoDePreset,
  presetDe,
  textoDelPeriodo,
} from "../../casos-uso/compartido/periodo.ts";
import { Boton } from "./boton.tsx";
import { cn } from "./cn.ts";
import { Enlace } from "./enlace-next.ts";

const CHIP =
  "presionable inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 pointer-coarse:h-10 rounded-md border border-borde bg-superficie px-3 text-[13px] font-medium text-texto-2 no-underline shadow-tarjeta hover:border-borde-fuerte hover:text-texto aria-pressed:border-acento/40 aria-pressed:bg-acento-suave aria-pressed:text-texto";

const BOTON_DE_ANIO =
  "presionable inline-flex size-9 cursor-pointer items-center justify-center rounded-md text-texto-2 hover:bg-superficie-2 hover:text-texto pointer-coarse:size-11";

const SIN_PERIODO = ["desde", "hasta", "mes", "pagina"] as const;

export function FiltroDePeriodo({
  hoy,
  periodo,
  children,
}: {
  /** El mes de hoy, `AAAA-MM`. */
  readonly hoy: string;
  /** El período en uso (el de la dirección o el de la pantalla por defecto). */
  readonly periodo: Periodo;
  /** Otros filtros que van en la misma fila. */
  readonly children?: ReactNode;
}) {
  const ruta = usePathname();
  const actuales = useSearchParams();
  const router = useRouter();
  const idDelSelector = useId();
  const selector = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const [anio, setAnio] = useState(() => Number.parseInt(periodo.desde, 10));
  const [primero, setPrimero] = useState<string | null>(null);
  const [segundo, setSegundo] = useState<string | null>(null);

  const elegido = presetDe(periodo, hoy);
  const enlaceDe = (p: Periodo): string => {
    const consulta = new URLSearchParams(actuales.toString());
    for (const clave of SIN_PERIODO) {
      consulta.delete(clave);
    }
    consulta.set("desde", p.desde);
    consulta.set("hasta", p.hasta);
    return `${ruta}?${consulta}`;
  };

  // El rango que se está armando en el selector.
  const armado: Periodo | null =
    primero === null ? null : ordenarPeriodo(primero, segundo ?? primero);
  const demasiado =
    armado !== null && mesesDelPeriodo(armado) > MESES_MAXIMOS_DE_PERIODO;

  function alAbrir(evento: { readonly newState: string }) {
    if (evento.newState !== "open") {
      return;
    }
    setAnio(Number.parseInt(periodo.desde, 10));
    setPrimero(periodo.desde);
    setSegundo(periodo.hasta);
    const caja = boton.current?.getBoundingClientRect();
    const hoja = selector.current;
    if (caja && hoja) {
      const ancho = Math.min(300, window.innerWidth - 16);
      hoja.style.width = `${ancho}px`;
      hoja.style.top = `${Math.round(caja.bottom + 6)}px`;
      // Si no entra debajo, se sube lo justo para quedar a la vista.
      const alto = hoja.getBoundingClientRect().height;
      const maximo = window.innerHeight - alto - 8;
      if (caja.bottom + 6 > maximo) {
        hoja.style.top = `${Math.round(Math.max(8, maximo))}px`;
      }
      hoja.style.left = `${Math.round(
        Math.max(8, Math.min(caja.left, window.innerWidth - ancho - 8)),
      )}px`;
    }
  }

  function tocar(mes: string) {
    if (primero === null || segundo !== null) {
      setPrimero(mes);
      setSegundo(null);
    } else {
      setSegundo(mes);
    }
  }

  function aplicar() {
    if (armado === null || demasiado) {
      return;
    }
    selector.current?.hidePopover();
    router.push(enlaceDe(armado));
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0">
        {PRESETS_DE_PERIODO.map((preset) => (
          <Enlace
            key={preset}
            href={enlaceDe(periodoDePreset(preset, hoy))}
            aria-pressed={elegido === preset}
            className={CHIP}
          >
            {ETIQUETA_DE_PRESET[preset]}
          </Enlace>
        ))}
        <button
          ref={boton}
          type="button"
          popoverTarget={idDelSelector}
          aria-pressed={elegido === null}
          aria-haspopup="dialog"
          className={CHIP}
        >
          <CalendarRange aria-hidden="true" className="size-4" />
          Elegir…
        </button>
        {children}
      </div>
      <p className="m-0 text-[13px] text-texto-3" data-periodo-elegido>
        {textoDelPeriodo(periodo)}
      </p>

      <div
        ref={selector}
        id={idDelSelector}
        popover="auto"
        role="dialog"
        aria-label="Elegir período"
        onToggle={alAbrir}
        className="fixed m-0 rounded-tarjeta border border-borde bg-superficie p-3 text-texto shadow-flota"
      >
        <div className="mb-2 flex items-center justify-between">
          <button
            type="button"
            aria-label="Año anterior"
            onClick={() => setAnio(anio - 1)}
            className={BOTON_DE_ANIO}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </button>
          <span className="cifras font-semibold">{anio}</span>
          <button
            type="button"
            aria-label="Año siguiente"
            onClick={() => setAnio(anio + 1)}
            className={BOTON_DE_ANIO}
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </button>
        </div>
        <div className="grid grid-cols-4 gap-y-1">
          {MESES_CORTOS.map((nombre, i) => {
            const mes = `${`${anio}`.padStart(4, "0")}-${`${i + 1}`.padStart(2, "0")}`;
            const dentro =
              armado !== null && mes >= armado.desde && mes <= armado.hasta;
            const izquierda = armado !== null && mes === armado.desde;
            const derecha = armado !== null && mes === armado.hasta;
            return (
              <button
                key={mes}
                type="button"
                aria-pressed={dentro}
                aria-label={textoDelPeriodo({ desde: mes, hasta: mes })}
                onClick={() => tocar(mes)}
                className={cn(
                  "h-9 cursor-pointer text-[13px] font-medium pointer-coarse:h-11",
                  dentro
                    ? "bg-acento-suave text-texto"
                    : "rounded-md text-texto-2 hover:bg-superficie-2 hover:text-texto",
                  izquierda && "rounded-l-md bg-acento text-sobre-acento",
                  derecha && "rounded-r-md bg-acento text-sobre-acento",
                  mes === hoy &&
                    !izquierda &&
                    !derecha &&
                    "underline underline-offset-4",
                )}
              >
                {nombre}
              </button>
            );
          })}
        </div>
        <p
          className={cn(
            "m-0 mt-2 min-h-5 text-[12px]",
            demasiado ? "text-peligro" : "text-texto-3",
          )}
        >
          {demasiado
            ? `Como mucho ${MESES_MAXIMOS_DE_PERIODO} meses.`
            : armado === null
              ? "Tocá el mes desde y el mes hasta."
              : segundo === null
                ? "Tocá el mes hasta, o aplicá solo este mes."
                : textoDelPeriodo(armado)}
        </p>
        <div className="mt-2 flex justify-end gap-2">
          <Boton
            variante="fantasma"
            type="button"
            onClick={() => selector.current?.hidePopover()}
          >
            Cancelar
          </Boton>
          <Boton
            variante="primario"
            type="button"
            disabled={armado === null || demasiado}
            onClick={aplicar}
          >
            Aplicar
          </Boton>
        </div>
      </div>
    </div>
  );
}
