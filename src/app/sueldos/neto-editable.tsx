"use client";

/** El neto de una persona: texto con un lápiz que lo vuelve fila editable (✓/✕). */

import { Pencil } from "lucide-react";
import { useState } from "react";
import type { EstadoFormulario } from "../_ui/formulario-abm.tsx";
import { FilaEditable } from "../servicios/[id]/_molde/fila-editable.tsx";

export function NetoEditable({
  texto,
  inicial,
  accion,
}: {
  readonly texto: string;
  readonly inicial: string;
  readonly accion: (
    previo: EstadoFormulario,
    formulario: FormData,
  ) => Promise<EstadoFormulario>;
}) {
  const [editando, setEditando] = useState(false);
  return editando ? (
    <FilaEditable
      campos={[{ nombre: "neto", etiqueta: "Neto (ARS)", ancho: 9 }]}
      inicial={{ neto: inicial }}
      accion={accion}
      alCancelar={() => setEditando(false)}
    />
  ) : (
    <span className="flex items-center justify-end gap-2">
      <span className="cifras whitespace-nowrap">{texto}</span>
      <button
        type="button"
        onClick={() => setEditando(true)}
        aria-label="Editar neto"
        className="grid size-8 cursor-pointer place-items-center rounded-control text-texto-2 hover:bg-superficie-2 pointer-coarse:size-11"
      >
        <Pencil aria-hidden="true" className="size-4" />
      </button>
    </span>
  );
}
