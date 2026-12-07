"use client";

/**
 * Un hito como fila de checklist: casilla + nombre y, si está hecho, fecha y
 * autor debajo. Subir y quitar son íconos que aparecen al pasar el mouse (en
 * el celular, siempre). Tildar pide confirmación; destildar, confirmación y
 * motivo; quitar, confirmación.
 */

import { ArrowUp, FileText, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { Enlace } from "../../_ui/enlace-next.ts";
import type { EstadoFormulario } from "../../_ui/formulario-abm.tsx";
import { Confirmar } from "../[id]/_molde/confirmar.tsx";
import { FilaEditable } from "../[id]/_molde/fila-editable.tsx";

const ICONO =
  "grid size-7 cursor-pointer place-items-center rounded-control text-texto-3 hover:bg-superficie-2 hover:text-texto pointer-coarse:size-11";

/** Los campos de lo que se cobra al editar el hito: un select y, según lo elegido, la moneda y el importe o el porcentaje. */
const CAMPOS_DE_EDICION = [
  { nombre: "texto", etiqueta: "Hito", requerido: true, crece: true },
  {
    nombre: "cobro",
    etiqueta: "Se cobra",
    tipo: "opcion",
    opciones: [
      { valor: "importe", texto: "Por importe" },
      { valor: "porcentaje", texto: "Por porcentaje" },
    ],
  },
  {
    nombre: "cobroMoneda",
    etiqueta: "Moneda",
    tipo: "opcion",
    requerido: true,
    ancho: 5,
    opciones: [
      { valor: "ARS", texto: "ARS" },
      { valor: "USD", texto: "USD" },
    ],
    soloSi: { campo: "cobro", valor: "importe" },
  },
  {
    nombre: "cobroImporte",
    etiqueta: "Importe",
    ancho: 7,
    requerido: true,
    soloSi: { campo: "cobro", valor: "importe" },
  },
  {
    nombre: "cobroPorcentaje",
    etiqueta: "Porcentaje",
    ancho: 5,
    requerido: true,
    soloSi: { campo: "cobro", valor: "porcentaje" },
  },
] as const;

export function FilaDeHito({
  texto,
  cobro,
  escrito,
  emitirFactura,
  realizado,
  puedeTildar,
  tildar,
  destildar,
  subir,
  quitar,
  editar,
}: {
  readonly texto: string;
  /** H1: lo que se cobra (`null` si no se cobra): `USD 1.200,00` o `30 %` y, si se sabe, su valor en plata. */
  readonly cobro: {
    readonly etiqueta: string;
    readonly monto: string | null;
  } | null;
  /** Lo guardado, para editarlo en el lugar. */
  readonly escrito: Readonly<Record<string, string>>;
  /** H1: el enlace de «Emitir factura por este hito» (el hito está hecho, se cobra y la etapa admite facturar). */
  readonly emitirFactura: string | null;
  /** `25/10/2026 · Admin`, o `null` si no está hecho. */
  readonly realizado: string | null;
  /** `null`: no se puede editar (hecho, o la etapa no arma). */
  readonly editar:
    | ((
        previo: EstadoFormulario,
        formulario: FormData,
      ) => Promise<EstadoFormulario>)
    | null;
  readonly puedeTildar: boolean;
  readonly tildar: (formulario: FormData) => Promise<void>;
  readonly destildar: (formulario: FormData) => Promise<void>;
  /** `null`: el primero, o no se arma la lista. */
  readonly subir: (() => Promise<void>) | null;
  /** `null`: no se puede quitar (hecho, o la etapa no arma). */
  readonly quitar: (() => Promise<void>) | null;
}) {
  const hecho = realizado !== null;
  const [editando, setEditando] = useState(false);
  if (editando && editar !== null) {
    return (
      <li data-hito={texto} className="border-b border-borde last:border-b-0">
        <FilaEditable
          campos={CAMPOS_DE_EDICION}
          inicial={escrito}
          accion={editar}
          alCancelar={() => setEditando(false)}
        />
      </li>
    );
  }
  return (
    <li
      data-hito={texto}
      className="group flex items-start gap-2.5 border-b border-borde py-2 last:border-b-0"
    >
      <Confirmar
        titulo={
          hecho
            ? `¿Destildar el hito "${texto}"?`
            : `¿Marcar "${texto}" como hecho?`
        }
        {...(hecho
          ? { texto: "Queda registrado como observación del servicio." }
          : {})}
        textoDeAccion={hecho ? "Destildar" : "Confirmar"}
        accion={hecho ? destildar : tildar}
        conMotivo={hecho}
        motivoObligatorio={hecho}
        peligro={hecho}
      >
        {(abrir) => (
          <input
            type="checkbox"
            checked={hecho}
            disabled={!puedeTildar}
            onChange={abrir}
            aria-label={hecho ? `Destildar "${texto}"` : `Tildar "${texto}"`}
            className="mt-0.5 size-[18px] shrink-0 cursor-pointer accent-acento disabled:cursor-default pointer-coarse:size-6"
          />
        )}
      </Confirmar>
      <div className="min-w-0 flex-1">
        <div
          className={`text-sm ${hecho ? "text-texto-2 line-through decoration-texto-3/60" : "text-texto"}`}
        >
          {texto}
        </div>
        {cobro === null ? null : (
          <div
            data-hito-cobro
            className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5"
          >
            <span className="cifras rounded-full bg-acento-suave px-2 text-xs leading-5 font-medium text-acento">
              Se cobra · {cobro.etiqueta}
              {cobro.monto === null ? "" : ` · ${cobro.monto}`}
            </span>
            {emitirFactura === null ? null : (
              <Enlace
                href={emitirFactura}
                scroll={false}
                data-emitir-factura
                className="inline-flex items-center gap-1 text-xs font-medium text-acento no-underline hover:underline"
              >
                <FileText aria-hidden="true" className="size-3.5" />
                Emitir factura por este hito
              </Enlace>
            )}
          </div>
        )}
        {hecho ? (
          <div data-hito-realizado className="text-xs text-texto-3">
            {realizado}
          </div>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100">
        {subir === null ? null : (
          <form action={subir}>
            <button
              type="submit"
              aria-label={`Subir "${texto}"`}
              title="Subir"
              className={ICONO}
            >
              <ArrowUp aria-hidden="true" className="size-4" />
            </button>
          </form>
        )}
        {editar === null ? null : (
          <button
            type="button"
            onClick={() => setEditando(true)}
            aria-label={`Editar "${texto}"`}
            title="Editar"
            className={ICONO}
          >
            <Pencil aria-hidden="true" className="size-4" />
          </button>
        )}
        {quitar === null ? null : (
          <Confirmar
            titulo={`¿Quitar el hito "${texto}"?`}
            textoDeAccion="Quitar"
            accion={quitar}
          >
            {(abrir) => (
              <button
                type="button"
                onClick={abrir}
                aria-label={`Quitar "${texto}"`}
                title="Quitar"
                className={`${ICONO} hover:text-peligro`}
              >
                <Trash2 aria-hidden="true" className="size-4" />
              </button>
            )}
          </Confirmar>
        )}
      </div>
    </li>
  );
}
