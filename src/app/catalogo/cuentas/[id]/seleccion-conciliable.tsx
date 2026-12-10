"use client";

import { type ReactNode, useState } from "react";
import { useFormStatus } from "react-dom";
import { Boton } from "../../../_ui/boton.tsx";
import {
  type EstadoFormulario,
  FormularioAbm,
} from "../../../_ui/formulario-abm.tsx";

export function SeleccionConciliable({
  accion,
  ruta,
  lineas,
  hayRegistros,
  children,
}: {
  readonly accion: (
    previo: EstadoFormulario,
    formulario: FormData,
  ) => Promise<EstadoFormulario>;
  readonly ruta: string;
  readonly lineas: readonly { id: string; centavos: bigint }[];
  readonly hayRegistros: boolean;
  readonly children: ReactNode;
}) {
  const [compensa, permitirCompensar] = useState(false);
  return (
    <div
      onChange={(evento) => {
        const control = evento.target;
        if (!(control instanceof HTMLInputElement) || control.form === null)
          return;
        const seleccion = new FormData(control.form);
        const ids = new Set(seleccion.getAll("lineas"));
        const elegidas = lineas.filter((l) => ids.has(l.id));
        permitirCompensar(
          seleccion.getAll("registros").length === 0 &&
            elegidas.length >= 2 &&
            elegidas.reduce((suma, l) => suma + l.centavos, 0n) === 0n,
        );
      }}
    >
      <FormularioAbm
        accion={accion}
        campos={[]}
        elegibles={{}}
        inicial={{ escrito: {}, errores: {} }}
        rutaAlCancelar={ruta}
        enviar={{
          texto: "Conciliar selección",
          variante: "primario",
          oculto: !hayRegistros || compensa,
        }}
      >
        {children}
        {compensa ? <BotonCompensar /> : null}
      </FormularioAbm>
    </div>
  );
}

function BotonCompensar() {
  const { pending } = useFormStatus();
  return (
    <Boton
      type="submit"
      name="modo"
      value="anular"
      variante="primario"
      cargando={pending}
    >
      Se anulan entre sí
    </Boton>
  );
}
