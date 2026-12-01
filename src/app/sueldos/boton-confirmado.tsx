"use client";

/** Un botón que pide confirmación antes de la acción (Registrar, Volver a borrador). */

import { Boton, type VarianteDeBoton } from "../_ui/boton.tsx";
import { Confirmar } from "../servicios/[id]/_molde/confirmar.tsx";

export function BotonConfirmado({
  etiqueta,
  variante,
  titulo,
  texto,
  peligro = true,
  accion,
}: {
  readonly etiqueta: string;
  readonly variante: VarianteDeBoton;
  readonly titulo: string;
  readonly texto: string;
  readonly peligro?: boolean;
  readonly accion: (formulario: FormData) => void | Promise<void>;
}) {
  return (
    <Confirmar
      titulo={titulo}
      texto={texto}
      textoDeAccion={etiqueta}
      peligro={peligro}
      accion={accion}
    >
      {(abrir) => (
        <Boton type="button" variante={variante} onClick={abrir}>
          {etiqueta}
        </Boton>
      )}
    </Confirmar>
  );
}
