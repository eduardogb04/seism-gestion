"use client";

/**
 * El archivo que leyó el lector de comprobantes, ya subido al servidor: va en
 * el formulario como el campo oculto `subidaId` (con su nombre en
 * `subidaNombre`) y vuelve en lo escrito si el guardado sale con errores, así
 * no se pierde como se pierde el `input type=file`. Al guardar, la acción lo
 * adjunta (`ejecutarConArchivoDesdePantalla`).
 *
 * El lector lo avisa con `EVENTO_DE_ADJUNTO_LEIDO` sobre el formulario.
 * «Quitar» lo saca; si la persona elige otro archivo en el campo, gana el elegido.
 */

import { Paperclip } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** El evento con que el lector deja (o, con `null`, saca) el archivo subido. */
export const EVENTO_DE_ADJUNTO_LEIDO = "seism-adjunto-leido";

export type AdjuntoLeido = {
  readonly subidaId: string;
  readonly nombre: string;
};

const CAMPO_NOMBRE = "subidaNombre";

function esAdjuntoLeido(valor: unknown): valor is AdjuntoLeido {
  return (
    typeof valor === "object" &&
    valor !== null &&
    typeof (valor as { subidaId?: unknown }).subidaId === "string" &&
    typeof (valor as { nombre?: unknown }).nombre === "string"
  );
}

export function AdjuntoLeidoDelFormulario({
  escrito,
  error,
}: {
  /** Lo escrito con que volvió el formulario: trae la subida si el guardado falló. */
  readonly escrito: Readonly<Record<string, string>>;
  readonly error?: string | undefined;
}) {
  const raiz = useRef<HTMLDivElement>(null);
  const subidaId = escrito.subidaId ?? "";
  const [leido, setLeido] = useState<AdjuntoLeido | null>(
    subidaId === ""
      ? null
      : { subidaId, nombre: escrito[CAMPO_NOMBRE] ?? "archivo leído" },
  );

  useEffect(() => {
    const formulario = raiz.current?.closest("form");
    if (formulario === null || formulario === undefined) {
      return;
    }
    const alLeer = (evento: Event) => {
      const detalle = (evento as CustomEvent<unknown>).detail;
      setLeido(esAdjuntoLeido(detalle) ? detalle : null);
    };
    // Elegir un archivo en el campo «Comprobante» le gana al leído.
    const alCambiar = (evento: Event) => {
      const control = evento.target;
      if (
        control instanceof HTMLInputElement &&
        control.type === "file" &&
        (control.files?.length ?? 0) > 0
      ) {
        setLeido(null);
      }
    };
    formulario.addEventListener(EVENTO_DE_ADJUNTO_LEIDO, alLeer);
    formulario.addEventListener("change", alCambiar);
    return () => {
      formulario.removeEventListener(EVENTO_DE_ADJUNTO_LEIDO, alLeer);
      formulario.removeEventListener("change", alCambiar);
    };
  }, []);

  return (
    // Vacío no ocupa lugar (ni el espacio entre campos), pero queda en el formulario para escuchar al lector.
    <div
      ref={raiz}
      data-adjunto-leido={leido === null ? undefined : true}
      className={leido === null ? "hidden" : undefined}
    >
      {leido === null ? null : (
        <>
          <input type="hidden" name="subidaId" value={leido.subidaId} />
          <input type="hidden" name={CAMPO_NOMBRE} value={leido.nombre} />
          <p className="mt-2 flex items-start gap-1.5 text-[13px] leading-5 text-texto-2">
            <Paperclip
              aria-hidden="true"
              className="mt-0.75 size-3.5 shrink-0"
            />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              Archivo leído:{" "}
              <strong className="font-medium">{leido.nombre}</strong> · se
              adjunta al guardar ·{" "}
              <button
                type="button"
                onClick={() => setLeido(null)}
                className="cursor-pointer rounded-sm font-medium text-acento underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento"
              >
                Quitar
              </button>
            </span>
          </p>
          {error === undefined ? null : (
            <p role="alert" className="mt-1 text-[13px] text-peligro">
              {error}
            </p>
          )}
        </>
      )}
    </div>
  );
}
