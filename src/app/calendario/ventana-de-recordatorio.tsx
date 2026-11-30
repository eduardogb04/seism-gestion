/**
 * Las ventanas de un recordatorio o reunión propio (R15): el panel de uno del
 * calendario (`?evento=`), con sus acciones y su salida a Google Calendar y a un
 * `.ics`, y el formulario de uno nuevo (`?nuevo=recordatorio`) o de su edición
 * (`?editar=`).
 */

import { CalendarPlus, Download } from "lucide-react";
import type { OpcionesPorCampo } from "../../casos-uso/abm/abm.ts";
import { diaConBarras } from "../../casos-uso/abm/definicion.ts";
import type { RecordatorioVisto } from "../../casos-uso/calendario/recordatorios.ts";
import {
  ETIQUETAS_DE_RECORDATORIO,
  enlaceDeGoogleCalendar,
} from "../../casos-uso/compartido/para-pantallas.ts";
import type { ErrorDeLogin } from "../../casos-uso/sesion/errores.ts";
import { clasesDeBoton } from "../_ui/boton.tsx";
import { cn } from "../_ui/cn.ts";
import { Enlace } from "../_ui/enlace-next.ts";
import { ErrorEnPantalla } from "../_ui/error-en-pantalla.tsx";
import type { EstadoFormulario } from "../_ui/formulario-abm.tsx";
import { Ventana } from "../_ui/ventana.tsx";
import { crearRecordatorio, editarRecordatorio } from "./acciones.ts";
import { AccionesDeRecordatorio } from "./acciones-de-recordatorio.tsx";
import { PUNTO_DE_TIPO } from "./eventos.ts";
import { FormularioDeRecordatorio } from "./formulario-de-recordatorio.tsx";

function Dato({
  nombre,
  children,
}: {
  readonly nombre: string;
  readonly children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-texto-3">{nombre}</dt>
      <dd className="m-0 break-words">{children}</dd>
    </div>
  );
}

const CADA: Readonly<Record<string, string>> = {
  semanal: "Cada semana",
  mensual: "Cada mes",
};

/** `HH:MM` más los minutos, como `HH:MM` (del mismo día o del siguiente). */
function horaDeFin(hora: string, minutos: number): string {
  const [h = 0, m = 0] = hora.split(":").map(Number);
  const total = (h * 60 + m + minutos) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function textoDeAviso(dias: number): string {
  if (dias === 0) return "El mismo día";
  if (dias === 7) return "1 semana antes";
  return dias === 1 ? "1 día antes" : `${dias} días antes`;
}

export function VentanaDeRecordatorio({
  recordatorio: r,
  fecha,
  rutaAlCerrar,
  rutaActual,
  hrefDeEdicion,
  error,
}: {
  readonly recordatorio: RecordatorioVisto;
  /** El día de la ocurrencia abierta, `aaaa-mm-dd`. */
  readonly fecha: string;
  readonly rutaAlCerrar: string;
  readonly rutaActual: string;
  readonly hrefDeEdicion: string;
  readonly error: ErrorDeLogin | null;
}) {
  const esUrl = r.lugar !== null && /^https?:\/\//i.test(r.lugar);
  return (
    <Ventana
      titulo={ETIQUETAS_DE_RECORDATORIO[r.tipo]}
      rutaAlCerrar={rutaAlCerrar}
    >
      <div className="flex flex-col gap-5">
        {error === null ? null : <ErrorEnPantalla error={error} />}
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className={cn(
              "mt-2 size-2.5 shrink-0 rounded-full",
              PUNTO_DE_TIPO.recordatorio,
            )}
          />
          <p
            className={cn(
              "m-0 text-lg font-semibold",
              r.hecho && "text-texto-3 line-through",
            )}
          >
            {r.titulo}
          </p>
        </div>
        <dl className="m-0 flex flex-col gap-4">
          <Dato nombre="Fecha">
            {diaConBarras(fecha)}
            {r.hecho ? (
              <span className="ml-2 font-medium text-exito">Hecho</span>
            ) : null}
          </Dato>
          <Dato nombre="Hora">
            {r.hora === null ? (
              "Todo el día"
            ) : (
              <span className="cifras">
                {r.hora}
                {r.duracionMinutos === null
                  ? ""
                  : ` a ${horaDeFin(r.hora, r.duracionMinutos)}`}
              </span>
            )}
          </Dato>
          {r.lugar === null ? null : (
            <Dato nombre="Lugar">
              {esUrl ? (
                <a href={r.lugar} target="_blank" rel="noopener noreferrer">
                  {r.lugar}
                </a>
              ) : (
                r.lugar
              )}
            </Dato>
          )}
          {r.descripcion === null ? null : (
            <Dato nombre="Descripción">
              <span className="whitespace-pre-line">{r.descripcion}</span>
            </Dato>
          )}
          {r.repeticion === "no" ? null : (
            <Dato nombre="Se repite">
              {CADA[r.repeticion]}
              {r.repetirHasta === null
                ? ""
                : ` hasta el ${diaConBarras(r.repetirHasta)}`}
            </Dato>
          )}
          {r.servicio === null ? null : (
            <Dato nombre="Servicio">
              <Enlace href={`/servicios/${r.servicio.id}`}>
                {r.servicio.codigo}
              </Enlace>
            </Dato>
          )}
          {r.cliente === null ? null : (
            <Dato nombre="Cliente">
              <Enlace href={`/catalogo/clientes/${r.cliente.id}`}>
                {r.cliente.nombre}
              </Enlace>
            </Dato>
          )}
          <Dato nombre="Responsable">{r.responsable}</Dato>
          <Dato nombre="Quién lo ve">
            {r.compartido ? "Lo ven todos" : "Solo su responsable"}
          </Dato>
          <Dato nombre="Aviso en la campana">{textoDeAviso(r.avisoDias)}</Dato>
        </dl>
        {r.puedeCambiar ? (
          <AccionesDeRecordatorio
            id={r.id}
            titulo={r.titulo}
            hecho={r.hecho}
            seRepite={r.repeticion !== "no"}
            hrefDeEdicion={hrefDeEdicion}
            rutaActual={rutaActual}
            rutaAlCerrar={rutaAlCerrar}
          />
        ) : null}
        <div className="flex flex-wrap gap-2 border-t border-borde pt-4">
          <a
            href={enlaceDeGoogleCalendar(r.paraExportar)}
            target="_blank"
            rel="noopener noreferrer"
            className={clasesDeBoton("secundario")}
          >
            <CalendarPlus aria-hidden="true" />
            Agregar a Google Calendar
          </a>
          <a
            href={`/calendario/recordatorio/${r.id}/ics`}
            download
            className={clasesDeBoton("secundario")}
          >
            <Download aria-hidden="true" />
            Descargar .ics
          </a>
        </div>
      </div>
    </Ventana>
  );
}

/** La ventana de uno nuevo (`recordatorio` es `null`) o la de editar uno. */
export function VentanaDeFormularioDeRecordatorio({
  recordatorio,
  fecha,
  elegibles,
  rutaAlCerrar,
}: {
  readonly recordatorio: RecordatorioVisto | null;
  /** El día que viene precargado en uno nuevo, `aaaa-mm-dd` o `""`. */
  readonly fecha: string;
  readonly elegibles: OpcionesPorCampo;
  readonly rutaAlCerrar: string;
}) {
  const inicial: EstadoFormulario = {
    escrito: recordatorio?.escrito ?? {
      tipo: "reunion",
      fecha,
      hora: "",
      duracionMinutos: "60",
      repeticion: "no",
      avisoDias: "1",
      visibilidad: "todos",
    },
    errores: {},
  };
  return (
    <Ventana
      titulo={recordatorio === null ? "Nuevo recordatorio o reunión" : "Editar"}
      rutaAlCerrar={rutaAlCerrar}
    >
      <FormularioDeRecordatorio
        accion={
          recordatorio === null
            ? crearRecordatorio.bind(null, rutaAlCerrar)
            : editarRecordatorio.bind(null, recordatorio.id, rutaAlCerrar)
        }
        inicial={inicial}
        elegibles={elegibles}
        rutaAlCancelar={rutaAlCerrar}
        textoDeEnvio={recordatorio === null ? "Crear" : "Guardar"}
      />
    </Ventana>
  );
}
