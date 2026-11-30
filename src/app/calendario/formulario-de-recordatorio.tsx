"use client";

/**
 * El formulario de un recordatorio o reunión nuevo o de su edición (R15), dentro
 * de la ventana: título, tipo (botones con ícono), fecha, todo el día u hora con
 * duración, lugar, descripción, repetición, aviso, quién lo ve y el vínculo
 * opcional a un cliente o servicio. Lo que cambia según lo elegido (la hora, el
 * «repetir hasta») se muestra o se oculta; lo rechazado vuelve por campo.
 */

import { Bell, Ellipsis, type LucideIcon, Phone, Users } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { OpcionesPorCampo } from "../../casos-uso/abm/abm.ts";
import {
  ETIQUETAS_DE_RECORDATORIO,
  TIPOS_DE_RECORDATORIO,
  type TipoDeRecordatorio,
} from "../../casos-uso/compartido/para-pantallas.ts";
import { Boton, clasesDeBoton } from "../_ui/boton.tsx";
import {
  CampoTexto,
  CampoTextoLargo,
  ErrorDeCampo,
} from "../_ui/campo-texto.tsx";
import { cn } from "../_ui/cn.ts";
import { Enlace } from "../_ui/enlace-next.ts";
import { ErrorEnPantalla } from "../_ui/error-en-pantalla.tsx";
import type { EstadoFormulario } from "../_ui/formulario-abm.tsx";
import { Selector } from "../_ui/selector.tsx";

const ICONOS: Record<TipoDeRecordatorio, LucideIcon> = {
  reunion: Users,
  recordatorio: Bell,
  llamada: Phone,
  otro: Ellipsis,
};

const DURACIONES = [
  { valor: "15", texto: "15 minutos" },
  { valor: "30", texto: "30 minutos" },
  { valor: "45", texto: "45 minutos" },
  { valor: "60", texto: "1 hora" },
  { valor: "90", texto: "1 hora y media" },
  { valor: "120", texto: "2 horas" },
  { valor: "180", texto: "3 horas" },
];

const AVISOS = [
  { valor: "0", texto: "El mismo día" },
  { valor: "1", texto: "1 día antes" },
  { valor: "3", texto: "3 días antes" },
  { valor: "7", texto: "1 semana antes" },
];

const REPETICIONES = [
  { valor: "no", texto: "No se repite" },
  { valor: "semanal", texto: "Cada semana" },
  { valor: "mensual", texto: "Cada mes" },
];

/** Las opciones, más la que ya tiene guardada si no es de las ofrecidas. */
function conLaActual(
  opciones: readonly { valor: string; texto: string }[],
  actual: string,
  texto: (valor: string) => string,
) {
  return opciones.some(({ valor }) => valor === actual) || actual === ""
    ? opciones
    : [...opciones, { valor: actual, texto: texto(actual) }];
}

export function FormularioDeRecordatorio({
  accion,
  inicial,
  elegibles,
  rutaAlCancelar,
  textoDeEnvio,
}: {
  readonly accion: (
    previo: EstadoFormulario,
    formulario: FormData,
  ) => Promise<EstadoFormulario>;
  readonly inicial: EstadoFormulario;
  readonly elegibles: OpcionesPorCampo;
  readonly rutaAlCancelar: string;
  readonly textoDeEnvio: string;
}) {
  const [estado, alEnviar, enviando] = useActionState(accion, inicial);
  const formulario = useRef<HTMLFormElement>(null);
  const primero = useRef(inicial);
  const e = estado.escrito;
  const [tipo, setTipo] = useState(e.tipo ?? "reunion");
  const [todoElDia, setTodoElDia] = useState((e.hora ?? "") === "");
  const [repeticion, setRepeticion] = useState(e.repeticion ?? "no");

  useEffect(() => {
    if (estado === primero.current) {
      return;
    }
    if (estado.hecho === true) {
      toast.success("Listo, quedó guardado.");
      formulario.current?.closest("dialog")?.close();
      return;
    }
    const raiz = formulario.current;
    (
      raiz?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
      raiz?.querySelector<HTMLElement>('[role="alert"]')
    )?.focus();
  }, [estado]);

  return (
    <form ref={formulario} action={alEnviar} className="flex flex-col gap-5">
      {estado.error === undefined ? null : (
        <ErrorEnPantalla error={estado.error} />
      )}
      <div className="flex flex-col gap-4">
        <CampoTexto
          etiqueta="Título"
          name="titulo"
          type="text"
          required
          maxLength={120}
          autoFocus
          defaultValue={e.titulo ?? ""}
          error={estado.errores.titulo}
          placeholder="Reunión con MARA, llamar al proveedor…"
        />

        <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
          <legend className="mb-1.5 p-0 text-[13px] leading-[18px] font-medium">
            Tipo
          </legend>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {TIPOS_DE_RECORDATORIO.map((valor) => {
              const Icono = ICONOS[valor];
              return (
                <label
                  key={valor}
                  className={cn(
                    "presionable flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-control border text-[13px] font-medium pointer-coarse:h-11",
                    tipo === valor
                      ? "border-acento bg-acento-suave text-acento"
                      : "border-borde-control bg-superficie text-texto-2 hover:bg-superficie-2",
                  )}
                >
                  <input
                    type="radio"
                    name="tipo"
                    value={valor}
                    checked={tipo === valor}
                    onChange={() => setTipo(valor)}
                    className="sr-only"
                  />
                  <Icono aria-hidden="true" className="size-4" />
                  {ETIQUETAS_DE_RECORDATORIO[valor]}
                </label>
              );
            })}
          </div>
          <ErrorDeCampo id="tipo" error={estado.errores.tipo} />
        </fieldset>

        <CampoTexto
          etiqueta="Fecha"
          name="fecha"
          type="date"
          required
          defaultValue={e.fecha ?? ""}
          error={estado.errores.fecha}
        />

        <div className="flex flex-col gap-2">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={todoElDia}
              onChange={(evento) => setTodoElDia(evento.target.checked)}
              className="size-4 cursor-pointer rounded-[4px]"
            />
            Todo el día
          </label>
          {todoElDia ? null : (
            <div className="grid grid-cols-2 gap-3">
              <CampoTexto
                etiqueta="Hora"
                name="hora"
                type="time"
                required
                defaultValue={e.hora || "09:00"}
                error={estado.errores.hora}
              />
              <Selector
                etiqueta="Duración"
                name="duracionMinutos"
                opcional
                defaultValue={e.duracionMinutos ?? "60"}
                error={estado.errores.duracionMinutos}
                opciones={[
                  { valor: "", texto: "Sin definir" },
                  ...conLaActual(
                    DURACIONES,
                    e.duracionMinutos ?? "",
                    (v) => `${v} minutos`,
                  ),
                ]}
              />
            </div>
          )}
        </div>

        <CampoTexto
          etiqueta="Lugar o enlace de la videollamada"
          name="lugar"
          type="text"
          opcional
          maxLength={200}
          defaultValue={e.lugar ?? ""}
          error={estado.errores.lugar}
        />
        <CampoTextoLargo
          etiqueta="Descripción"
          name="descripcion"
          opcional
          maxLength={1000}
          defaultValue={e.descripcion ?? ""}
          error={estado.errores.descripcion}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <Selector
            etiqueta="Se repite"
            name="repeticion"
            value={repeticion}
            onChange={(evento) => setRepeticion(evento.target.value)}
            opciones={REPETICIONES}
            error={estado.errores.repeticion}
          />
          {repeticion === "no" ? null : (
            <CampoTexto
              etiqueta="Repetir hasta"
              name="repetirHasta"
              type="date"
              opcional
              defaultValue={e.repetirHasta ?? ""}
              error={estado.errores.repetirHasta}
            />
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Selector
            etiqueta="Avisar en la campana"
            name="avisoDias"
            defaultValue={e.avisoDias ?? "1"}
            opciones={conLaActual(
              AVISOS,
              e.avisoDias ?? "1",
              (v) => `${v} días antes`,
            )}
            error={estado.errores.avisoDias}
          />
          <Selector
            etiqueta="Quién lo ve"
            name="visibilidad"
            defaultValue={e.visibilidad ?? "todos"}
            opciones={[
              { valor: "todos", texto: "Lo ven todos" },
              { valor: "yo", texto: "Solo yo" },
            ]}
            error={estado.errores.visibilidad}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Selector
            etiqueta="Cliente"
            name="clienteId"
            opcional
            defaultValue={e.clienteId ?? ""}
            opciones={[
              { valor: "", texto: "Ninguno" },
              ...(elegibles.clienteId ?? []),
            ]}
            error={estado.errores.clienteId}
          />
          <Selector
            etiqueta="Servicio"
            name="servicioId"
            opcional
            defaultValue={e.servicioId ?? ""}
            opciones={[
              { valor: "", texto: "Ninguno" },
              ...(elegibles.servicioId ?? []),
            ]}
            error={estado.errores.servicioId}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-borde pt-4 in-[.ventana]:sticky in-[.ventana]:bottom-0 in-[.ventana]:-mx-5 in-[.ventana]:-mb-6 in-[.ventana]:bg-superficie/95 in-[.ventana]:px-5 in-[.ventana]:pb-5 in-[.ventana]:backdrop-blur-sm">
        <Boton variante="primario" type="submit" cargando={enviando}>
          {enviando ? "Guardando…" : textoDeEnvio}
        </Boton>
        <Enlace
          href={rutaAlCancelar}
          scroll={false}
          className={clasesDeBoton("fantasma")}
        >
          Cancelar
        </Enlace>
      </div>
    </form>
  );
}
