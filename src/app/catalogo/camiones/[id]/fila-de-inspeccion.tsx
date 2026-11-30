"use client";

/**
 * Una inspección del historial de un camión (R11): fecha, tipo, resultado y el
 * servicio donde se hizo; el lápiz la vuelve editable en el lugar (fecha,
 * resultado y observaciones).
 */

import { Pencil } from "lucide-react";
import { useState } from "react";
import type { EstadoFormulario } from "../../../_ui/formulario-abm.tsx";
import {
  type CampoEnLinea,
  FilaEditable,
} from "../../../servicios/[id]/_molde/fila-editable.tsx";

const CAMPOS: readonly CampoEnLinea[] = [
  { nombre: "fecha", etiqueta: "Fecha", tipo: "fecha", requerido: true },
  {
    nombre: "resultado",
    etiqueta: "Resultado",
    tipo: "opcion",
    requerido: true,
    ancho: 8,
    opciones: [
      { valor: "aprobado", texto: "Aprobado" },
      { valor: "observado", texto: "Observado" },
    ],
  },
  {
    nombre: "observaciones",
    etiqueta: "Observaciones",
    ancho: 14,
    crece: true,
  },
];

export function FilaDeInspeccion({
  titulo,
  fecha,
  resultado,
  observaciones,
  servicio,
  inicial,
  editar,
}: {
  readonly titulo: string;
  /** dd/mm/aaaa. */
  readonly fecha: string;
  readonly resultado: string;
  readonly observaciones: string;
  /** El servicio donde se hizo, ya como enlace. */
  readonly servicio: React.ReactNode;
  readonly inicial: Readonly<Record<string, string>>;
  /** `null`: quien mira no puede corregir. */
  readonly editar:
    | ((
        previo: EstadoFormulario,
        formulario: FormData,
      ) => Promise<EstadoFormulario>)
    | null;
}) {
  const [editando, setEditando] = useState(false);
  if (editando && editar !== null) {
    return (
      <li
        data-inspeccion={titulo}
        className="border-b border-borde last:border-b-0"
      >
        <FilaEditable
          campos={CAMPOS}
          inicial={inicial}
          accion={editar}
          alCancelar={() => setEditando(false)}
        />
      </li>
    );
  }
  return (
    <li
      data-inspeccion={titulo}
      className="group flex items-start gap-2.5 border-b border-borde py-2 last:border-b-0"
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 text-sm text-texto">
          <span className="cifras">{fecha}</span>
          <span>{titulo}</span>
          <span
            className={
              resultado === "observado"
                ? "rounded-full bg-aviso-suave px-2 text-xs text-aviso"
                : "text-xs text-texto-3"
            }
          >
            {resultado === "observado" ? "Observado" : "Aprobado"}
          </span>
        </div>
        <div className="text-xs text-texto-3">
          {servicio}
          {observaciones === "" ? null : (
            <span>
              {servicio === null ? "" : " · "}
              {observaciones}
            </span>
          )}
        </div>
      </div>
      {editar === null ? null : (
        <button
          type="button"
          onClick={() => setEditando(true)}
          aria-label={`Editar la inspección ${titulo} del ${fecha}`}
          title="Editar"
          className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-control text-texto-3 hover:bg-superficie-2 hover:text-texto md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 pointer-coarse:size-11"
        >
          <Pencil aria-hidden="true" className="size-4" />
        </button>
      )}
    </li>
  );
}
