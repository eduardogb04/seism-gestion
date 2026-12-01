"use client";

import { useActionState } from "react";
import { Boton } from "../../_ui/boton.tsx";
import { CampoTexto } from "../../_ui/campo-texto.tsx";
import { type EstadoDeConfiguracionIa, guardarIa } from "./acciones.ts";

/** El modelo de lectura y el tope mensual, editables por un administrador. */
export function FormularioDeIa({
  modelo,
  tope,
}: {
  readonly modelo: string;
  readonly tope: string;
}) {
  const [estado, accion, enviando] = useActionState<
    EstadoDeConfiguracionIa,
    FormData
  >(guardarIa, {});
  return (
    <form action={accion} className="flex flex-col gap-4">
      <CampoTexto
        etiqueta="Modelo para leer comprobantes (OpenRouter)"
        name="modelo"
        defaultValue={modelo}
        required
        error={estado.error}
      />
      <CampoTexto
        etiqueta="Tope mensual de gasto (USD)"
        name="tope"
        inputMode="decimal"
        defaultValue={tope}
        required
      />
      <div className="flex items-center gap-3">
        <Boton variante="primario" type="submit" cargando={enviando}>
          {enviando ? "Guardando…" : "Guardar"}
        </Boton>
        {estado.guardado === true ? (
          <span role="status" className="text-[13px] text-texto-2">
            Listo, quedó guardado.
          </span>
        ) : null}
      </div>
    </form>
  );
}
