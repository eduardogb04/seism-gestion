"use client";

/**
 * Un camión del cliente como fila de lista (R11): la patente del tractor, la
 * de la cisterna en gris y cuatro chips con las inspecciones que se le hacen.
 * Mientras el servicio no esté finalizado los chips se tildan en el lugar y el
 * tacho quita el camión (con confirmación); después solo se ven.
 */

import { Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import {
  ETIQUETAS_CORTAS_DE_INSPECCION,
  ETIQUETAS_DE_INSPECCION,
  TIPOS_DE_INSPECCION,
  type TipoDeInspeccion,
} from "../../../casos-uso/compartido/para-pantallas.ts";
import { Confirmar } from "../[id]/_molde/confirmar.tsx";

const CHIP =
  "inline-flex h-6 items-center rounded-full border px-2 text-xs font-medium pointer-coarse:h-9";

export function FilaDeCamion({
  patente,
  cisterna,
  inspecciones,
  cambiar,
  quitar,
}: {
  readonly patente: string;
  readonly cisterna: string;
  readonly inspecciones: readonly TipoDeInspeccion[];
  /** `null`: la etapa no deja cambiar las inspecciones. */
  readonly cambiar: ((tipos: readonly string[]) => Promise<void>) | null;
  /** `null`: la etapa no deja quitar. */
  readonly quitar: (() => Promise<void>) | null;
}) {
  const [tildadas, setTildadas] =
    useState<readonly TipoDeInspeccion[]>(inspecciones);
  const [, empezar] = useTransition();
  const titulo = cisterna === "" ? patente : `${patente} · ${cisterna}`;
  const visibles =
    cambiar === null
      ? TIPOS_DE_INSPECCION.filter((tipo) => inspecciones.includes(tipo))
      : TIPOS_DE_INSPECCION;
  return (
    <li
      data-camion={patente}
      className="group flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-borde py-2 last:border-b-0"
    >
      <div className="min-w-0 flex-1 basis-40">
        <span className="cifras text-sm text-texto">{patente}</span>
        {cisterna === "" ? null : (
          <span className="cifras ml-2 text-xs text-texto-3">{cisterna}</span>
        )}
      </div>
      <ul className="m-0 flex list-none flex-wrap gap-1 p-0">
        {visibles.length === 0 ? (
          <li className="text-xs text-texto-3">Sin inspecciones</li>
        ) : (
          visibles.map((tipo) => {
            const activa = tildadas.includes(tipo);
            const etiqueta = ETIQUETAS_CORTAS_DE_INSPECCION[tipo];
            return (
              <li key={tipo}>
                {cambiar === null ? (
                  <span
                    title={ETIQUETAS_DE_INSPECCION[tipo]}
                    className={`${CHIP} border-transparent bg-acento-suave text-acento`}
                  >
                    {etiqueta}
                  </span>
                ) : (
                  <button
                    type="button"
                    aria-pressed={activa}
                    title={ETIQUETAS_DE_INSPECCION[tipo]}
                    aria-label={`${ETIQUETAS_DE_INSPECCION[tipo]} de ${titulo}`}
                    onClick={() => {
                      const siguientes = activa
                        ? tildadas.filter((otra) => otra !== tipo)
                        : TIPOS_DE_INSPECCION.filter(
                            (otra) => otra === tipo || tildadas.includes(otra),
                          );
                      setTildadas(siguientes);
                      empezar(async () => {
                        await cambiar(siguientes);
                      });
                    }}
                    className={`${CHIP} cursor-pointer ${
                      activa
                        ? "border-transparent bg-acento-suave text-acento"
                        : "border-borde-control text-texto-3 hover:bg-superficie-2"
                    }`}
                  >
                    {etiqueta}
                  </button>
                )}
              </li>
            );
          })
        )}
      </ul>
      {quitar === null ? null : (
        <Confirmar
          titulo={`¿Quitar el camión ${patente} del servicio?`}
          texto="Sigue en el padrón del cliente."
          textoDeAccion="Quitar"
          accion={quitar}
        >
          {(abrir) => (
            <button
              type="button"
              onClick={abrir}
              aria-label={`Quitar "${patente}"`}
              title="Quitar"
              className="grid size-7 cursor-pointer place-items-center rounded-control text-texto-3 hover:bg-superficie-2 hover:text-peligro pointer-coarse:size-11"
            >
              <Trash2 aria-hidden="true" className="size-4" />
            </button>
          )}
        </Confirmar>
      )}
    </li>
  );
}
