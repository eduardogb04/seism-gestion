"use client";

/**
 * Lo que se hace con un recordatorio abierto (R15): tildarlo como hecho,
 * terminar su repetición, editarlo y borrarlo (terminar y borrar confirman en
 * el lugar). Solo se dibuja si quien mira puede cambiarlo.
 */

import { CalendarOff, Check, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { Boton, clasesDeBoton } from "../_ui/boton.tsx";
import { Enlace } from "../_ui/enlace-next.ts";
import { Confirmar } from "../servicios/[id]/_molde/confirmar.tsx";
import {
  borrarRecordatorio,
  marcarRecordatorioHecho,
  terminarRepeticionDeRecordatorio,
} from "./acciones.ts";

export function AccionesDeRecordatorio({
  id,
  titulo,
  hecho,
  seRepite,
  hrefDeEdicion,
  rutaActual,
  rutaAlCerrar,
}: {
  readonly id: string;
  readonly titulo: string;
  readonly hecho: boolean;
  readonly seRepite: boolean;
  readonly hrefDeEdicion: string;
  /** El calendario con esta ventana abierta: a donde se vuelve en el lugar. */
  readonly rutaActual: string;
  /** El calendario sin ventana: a donde se sale al borrar. */
  readonly rutaAlCerrar: string;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {seRepite ? (
        <Confirmar
          titulo={`¿Terminar la repetición de «${titulo}»?`}
          texto="No ocurre más a partir de mañana. Lo ya pasado queda en el calendario."
          textoDeAccion="Terminar"
          accion={terminarRepeticionDeRecordatorio.bind(null, id, rutaActual)}
        >
          {(abrir) => (
            <Boton variante="secundario" type="button" onClick={abrir}>
              <CalendarOff aria-hidden="true" />
              Terminar repetición
            </Boton>
          )}
        </Confirmar>
      ) : (
        <form
          action={marcarRecordatorioHecho.bind(null, id, !hecho, rutaActual)}
        >
          <Boton variante={hecho ? "secundario" : "primario"} type="submit">
            {hecho ? (
              <RotateCcw aria-hidden="true" />
            ) : (
              <Check aria-hidden="true" />
            )}
            {hecho ? "Deshacer" : "Marcar hecho"}
          </Boton>
        </form>
      )}
      <Enlace
        href={hrefDeEdicion}
        scroll={false}
        className={clasesDeBoton("secundario")}
      >
        <Pencil aria-hidden="true" />
        Editar
      </Enlace>
      <Confirmar
        titulo={`¿Borrar «${titulo}»?`}
        {...(seRepite
          ? { texto: "Se borra el recordatorio y todas sus repeticiones." }
          : {})}
        textoDeAccion="Borrar"
        accion={borrarRecordatorio.bind(null, id, rutaAlCerrar)}
      >
        {(abrir) => (
          <Boton variante="discreto" type="button" onClick={abrir}>
            <Trash2 aria-hidden="true" />
            Borrar
          </Boton>
        )}
      </Confirmar>
    </div>
  );
}
