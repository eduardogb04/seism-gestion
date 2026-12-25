"use client";

/**
 * Dar de alta algo (un cliente, un proveedor) sin salir del formulario en el
 * que se está: una segunda ventana, centrada y encima, con el formulario
 * completo del ABM. Va en un portal porque el botón suele estar dentro de otro
 * <form> y los formularios no se anidan. Al guardar avisa con `alCrear` y se
 * cierra; lo escrito en el formulario de atrás no se toca.
 */

import { Plus, X } from "lucide-react";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Escrito } from "../../casos-uso/abm/definicion.ts";
import { Boton } from "./boton.tsx";
import { type EstadoFormulario, FormularioAbm } from "./formulario-abm.tsx";

/** Lo que el servidor arma para el formulario de la segunda ventana. */
export type FormularioEnLinea = Pick<
  ComponentProps<typeof FormularioAbm>,
  "campos" | "elegibles" | "inicial"
>;

export type ResultadoEnLinea = EstadoFormulario & {
  readonly creado?: { readonly id: string; readonly nombre: string };
};

export function AltaEnLinea({
  titulo,
  boton,
  destacado = false,
  formulario,
  prellenado,
  accion,
  alCrear,
}: {
  /** «Nuevo cliente», «Nuevo proveedor». */
  readonly titulo: string;
  /** El texto del botón que la abre (por defecto, el título). */
  readonly boton?: string;
  /** El botón se ve como principal (hay algo para crear que ya se sabe). */
  readonly destacado?: boolean;
  readonly formulario: FormularioEnLinea;
  /** Valores que se suman a los iniciales al abrir (lo que leyó la IA, por ejemplo). */
  readonly prellenado?: Escrito | undefined;
  readonly accion: (
    previo: EstadoFormulario,
    datos: FormData,
  ) => Promise<ResultadoEnLinea>;
  readonly alCrear: (creado: { id: string; nombre: string }) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const dialogo = useRef<HTMLDialogElement>(null);
  const idTitulo = `titulo-${titulo.toLowerCase().replaceAll(" ", "-")}`;

  useEffect(() => {
    if (abierto && dialogo.current !== null && !dialogo.current.open) {
      dialogo.current.showModal();
    }
  }, [abierto]);

  const enviar: ComponentProps<typeof FormularioAbm>["accion"] = async (
    previo,
    datos,
  ) => {
    const { creado, ...estado } = await accion(previo, datos);
    if (creado !== undefined) {
      alCrear(creado);
      dialogo.current?.close();
    }
    return estado;
  };

  return (
    <>
      {/* El nombre de un proveedor largo se corta: el botón no se sale en el celular. */}
      <div className="mt-1.5 [&>button]:max-w-full">
        <Boton
          variante={destacado ? "primario" : "fantasma"}
          type="button"
          onClick={() => setAbierto(true)}
        >
          <Plus aria-hidden="true" />
          <span className="truncate">{boton ?? titulo}</span>
        </Boton>
      </div>
      {abierto
        ? createPortal(
            // Lo que pasa adentro no es del formulario de atrás (React burbujea por el portal).
            // biome-ignore lint/a11y/noStaticElementInteractions: solo corta la propagación
            <div
              onInput={(evento) => evento.stopPropagation()}
              onKeyDown={(evento) => evento.stopPropagation()}
            >
              <dialog
                ref={dialogo}
                aria-labelledby={idTitulo}
                className="ventana ventana-centrada"
                onClose={() => setAbierto(false)}
                {...{ closedby: "any" }}
              >
                <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-borde bg-superficie/90 px-5 backdrop-blur-sm">
                  <h2
                    id={idTitulo}
                    className="m-0 truncate text-base font-semibold tracking-tight"
                  >
                    {titulo}
                  </h2>
                  <button
                    type="button"
                    aria-label="Cerrar"
                    title="Cerrar (Esc)"
                    onClick={() => dialogo.current?.close()}
                    className="presionable -mr-1.5 grid size-8 shrink-0 cursor-pointer place-items-center rounded-control text-texto-2 hover:bg-superficie-2 hover:text-texto pointer-coarse:size-11"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                </header>
                <div className="px-5 pt-5 pb-6">
                  <FormularioAbm
                    accion={enviar}
                    campos={formulario.campos}
                    elegibles={formulario.elegibles}
                    inicial={
                      prellenado === undefined
                        ? formulario.inicial
                        : {
                            ...formulario.inicial,
                            escrito: {
                              ...formulario.inicial?.escrito,
                              ...prellenado,
                            },
                          }
                    }
                    enviar={{ texto: "Guardar", variante: "primario" }}
                    rutaAlCancelar="#"
                    alCancelar={() => dialogo.current?.close()}
                  />
                </div>
              </dialog>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
