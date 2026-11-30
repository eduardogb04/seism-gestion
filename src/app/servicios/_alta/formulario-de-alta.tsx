"use client";

/**
 * El formulario del alta de un servicio con «+ Nuevo tipo» junto al selector de
 * tipo (SYSTEM_SPEC 7.1): el tipo se crea ahí mismo, entra al selector y queda
 * elegido, sin salir de la ventana ni perder lo escrito.
 */

import { Check, Plus, X } from "lucide-react";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { OpcionDeRelacion } from "../../../casos-uso/abm/abm.ts";
import { MODALIDADES } from "../../../casos-uso/abm/tipos-de-servicio.ts";
import { Boton } from "../../_ui/boton.tsx";
import { CampoTexto } from "../../_ui/campo-texto.tsx";
import { FormularioAbm } from "../../_ui/formulario-abm.tsx";
import { Selector } from "../../_ui/selector.tsx";
import { crearClienteEnLinea, crearTipoDeServicio } from "../acciones.ts";

const CAMPO_TIPO = "tipoServicioId";
const CAMPO_CLIENTE = "clienteId";

type FormularioDeCliente = Pick<
  ComponentProps<typeof FormularioAbm>,
  "campos" | "elegibles" | "inicial"
>;

export function FormularioDeAlta({
  elegibles,
  cliente,
  ...resto
}: ComponentProps<typeof FormularioAbm> & {
  readonly cliente: FormularioDeCliente;
}) {
  const [tipos, setTipos] = useState<readonly OpcionDeRelacion[]>(
    elegibles[CAMPO_TIPO] ?? [],
  );
  const [clientes, setClientes] = useState<readonly OpcionDeRelacion[]>(
    elegibles[CAMPO_CLIENTE] ?? [],
  );
  const [elegido, setElegido] = useState<{
    campo: string;
    id: string;
  } | null>(null);
  const raiz = useRef<HTMLDivElement>(null);

  // El registro recién creado ya es una opción: se elige en el selector del formulario.
  useEffect(() => {
    if (elegido === null) {
      return;
    }
    const selector = raiz.current?.querySelector<HTMLSelectElement>(
      `select[name="${elegido.campo}"]`,
    );
    if (selector !== null && selector !== undefined) {
      selector.value = elegido.id;
      selector.setCustomValidity("");
    }
    setElegido(null);
  }, [elegido]);

  return (
    <div ref={raiz}>
      <FormularioAbm
        {...resto}
        elegibles={{
          ...elegibles,
          [CAMPO_TIPO]: tipos,
          [CAMPO_CLIENTE]: clientes,
        }}
        despuesDe={{
          ...resto.despuesDe,
          [CAMPO_CLIENTE]: (
            <NuevoCliente
              formulario={cliente}
              alCrear={({ id, nombre }) => {
                setClientes((previos) => [
                  ...previos,
                  { valor: id, texto: nombre },
                ]);
                setElegido({ campo: CAMPO_CLIENTE, id });
              }}
            />
          ),
          [CAMPO_TIPO]: (
            <NuevoTipo
              alCrear={({ id, nombre }) => {
                setTipos((previos) => [
                  ...previos,
                  { valor: id, texto: nombre },
                ]);
                setElegido({ campo: CAMPO_TIPO, id });
              }}
            />
          ),
        }}
      />
    </div>
  );
}

function NuevoTipo({
  alCrear,
}: {
  readonly alCrear: (tipo: { id: string; nombre: string }) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const [modalidad, setModalidad] = useState("puntual");
  const [error, setError] = useState<string | undefined>(undefined);
  const [creando, setCreando] = useState(false);

  const cerrar = () => {
    setAbierto(false);
    setNombre("");
    setError(undefined);
  };
  const crear = async () => {
    setCreando(true);
    const resultado = await crearTipoDeServicio(nombre, modalidad);
    setCreando(false);
    if (resultado.ok) {
      alCrear(resultado);
      cerrar();
    } else {
      setError(resultado.mensaje);
    }
  };

  if (!abierto) {
    return (
      <div className="mt-1.5">
        <Boton
          variante="fantasma"
          type="button"
          onClick={() => setAbierto(true)}
        >
          <Plus aria-hidden="true" />
          Nuevo tipo
        </Boton>
      </div>
    );
  }
  // Sin `name`: estos controles no viajan con el formulario del servicio.
  return (
    <fieldset
      className="mt-2 flex flex-col gap-3 rounded-control border border-borde bg-superficie-2 p-3"
      onKeyDown={(evento) => {
        if (evento.key === "Enter") {
          evento.preventDefault();
          void crear();
        }
      }}
    >
      <legend className="px-1 text-[13px] font-medium text-texto">
        Nuevo tipo de servicio
      </legend>
      <CampoTexto
        type="text"
        etiqueta="Nombre del tipo"
        autoFocus
        value={nombre}
        onChange={(evento) => setNombre(evento.target.value)}
        error={error}
      />
      <Selector
        etiqueta="Modalidad por defecto"
        value={modalidad}
        onChange={(evento) => setModalidad(evento.target.value)}
        opciones={MODALIDADES.map(({ valor, etiqueta }) => ({
          valor,
          texto: etiqueta,
        }))}
      />
      <div className="flex gap-2">
        <Boton
          variante="primario"
          type="button"
          cargando={creando}
          onClick={() => void crear()}
        >
          <Check aria-hidden="true" />
          Crear tipo
        </Boton>
        <Boton variante="fantasma" type="button" onClick={cerrar}>
          <X aria-hidden="true" />
          Cancelar
        </Boton>
      </div>
    </fieldset>
  );
}

/**
 * «+ Nuevo cliente»: una segunda ventana, centrada y encima de la del servicio,
 * con el formulario completo del ABM de clientes. Va en un portal porque el
 * botón está dentro del <form> del servicio y los formularios no se anidan.
 */
function NuevoCliente({
  formulario,
  alCrear,
}: {
  readonly formulario: FormularioDeCliente;
  readonly alCrear: (cliente: { id: string; nombre: string }) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const dialogo = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (abierto && dialogo.current !== null && !dialogo.current.open) {
      dialogo.current.showModal();
    }
  }, [abierto]);

  const accion: ComponentProps<typeof FormularioAbm>["accion"] = async (
    previo,
    datos,
  ) => {
    const { creado, ...estado } = await crearClienteEnLinea(previo, datos);
    if (creado !== undefined) {
      alCrear(creado);
    }
    return estado;
  };

  return (
    <>
      <div className="mt-1.5">
        <Boton
          variante="fantasma"
          type="button"
          onClick={() => setAbierto(true)}
        >
          <Plus aria-hidden="true" />
          Nuevo cliente
        </Boton>
      </div>
      {abierto
        ? createPortal(
            // Lo que pasa adentro no es del formulario del servicio (React burbujea por el portal).
            // biome-ignore lint/a11y/noStaticElementInteractions: solo corta la propagación
            <div
              onInput={(evento) => evento.stopPropagation()}
              onKeyDown={(evento) => evento.stopPropagation()}
            >
              <dialog
                ref={dialogo}
                aria-labelledby="titulo-nuevo-cliente"
                className="ventana ventana-centrada"
                onClose={() => setAbierto(false)}
                {...{ closedby: "any" }}
              >
                <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-borde bg-superficie/90 px-5 backdrop-blur-sm">
                  <h2
                    id="titulo-nuevo-cliente"
                    className="m-0 truncate text-base font-semibold tracking-tight"
                  >
                    Nuevo cliente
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
                    accion={accion}
                    campos={formulario.campos}
                    elegibles={formulario.elegibles}
                    inicial={formulario.inicial}
                    enviar={{ texto: "Guardar cliente", variante: "primario" }}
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
