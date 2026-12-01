/**
 * La ventana lateral de un reporte (R16): la captura grande, lo que escribió
 * la persona, el contexto legible, y el estado y la respuesta para cambiar.
 */

import type { ReactNode } from "react";
import type { CampoAbm } from "../../../casos-uso/abm/definicion.ts";
import {
  ESTADOS,
  ETIQUETA_DE_ESTADO,
  ETIQUETA_DE_TIPO,
  ETIQUETA_DE_URGENCIA,
} from "../../../casos-uso/reportes/reportes.ts";
import type { ReporteLeido } from "../../../server/reportes.ts";
import { Enlace } from "../../_ui/enlace-next.ts";
import { FormularioAbm } from "../../_ui/formulario-abm.tsx";
import { Ventana } from "../../_ui/ventana.tsx";
import { responderReporte } from "../../reportes/acciones.ts";
import { fechaYHora } from "../../reportes/piezas.tsx";

const ESTADO: CampoAbm = {
  tipo: "opcion",
  etiqueta: "Estado",
  opciones: ESTADOS.map((e) => ({ valor: e, etiqueta: ETIQUETA_DE_ESTADO[e] })),
};
const RESPUESTA: CampoAbm = {
  tipo: "textoLargo",
  etiqueta: "Respuesta (la ve quien reportó)",
};

function Dato({
  titulo,
  children,
}: {
  readonly titulo: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex gap-3 text-[13px]">
      <dt className="w-24 shrink-0 text-texto-3">{titulo}</dt>
      <dd className="m-0 min-w-0 break-words text-texto">{children}</dd>
    </div>
  );
}

export function VentanaDeReporteAdmin({
  reporte,
  rutaAlCerrar,
}: {
  readonly reporte: ReporteLeido;
  readonly rutaAlCerrar: string;
}) {
  const { contexto } = reporte;
  return (
    <Ventana titulo="Reporte" rutaAlCerrar={rutaAlCerrar}>
      <div className="flex flex-col gap-5">
        {reporte.capturaId === null ? null : (
          <a
            href={`/documentos/${reporte.capturaId}?ver=1`}
            target="_blank"
            rel="noreferrer"
            title="Abrir la captura en grande"
          >
            {/* biome-ignore lint/performance/noImgElement: captura servida por la app, sin optimizar */}
            <img
              src={`/documentos/${reporte.capturaId}?ver=1`}
              alt="Captura de la pantalla"
              className="w-full rounded-control border border-borde"
            />
          </a>
        )}
        <div>
          <p className="m-0 text-[13px] text-texto-3">
            {ETIQUETA_DE_TIPO[reporte.tipo]}
            {reporte.urgencia === null
              ? ""
              : ` · ${ETIQUETA_DE_URGENCIA[reporte.urgencia]}`}
            {" · "}
            {reporte.persona} · {fechaYHora(reporte.creadoEn)}
          </p>
          <p className="m-0 mt-2 whitespace-pre-line text-texto">
            {reporte.texto}
          </p>
        </div>
        <dl className="m-0 flex flex-col gap-1.5 rounded-control bg-superficie-2 p-3">
          <Dato titulo="Pantalla">
            <Enlace href={reporte.ruta}>
              {reporte.tituloPantalla || reporte.ruta}
            </Enlace>
            <span className="block font-mono text-xs text-texto-3">
              {reporte.ruta}
            </span>
          </Dato>
          <Dato titulo="Navegador">{contexto.navegador}</Dato>
          <Dato titulo="Sistema">
            {contexto.sistema} · {contexto.celular ? "celular" : "escritorio"} ·{" "}
            {contexto.pantalla}
          </Dato>
          <Dato titulo="Tema">{contexto.tema}</Dato>
          <Dato titulo="Versión">{contexto.version || "—"}</Dato>
          {contexto.codigoDeError === null ? null : (
            <Dato titulo="Código">
              <span className="font-mono">{contexto.codigoDeError}</span>
            </Dato>
          )}
          <Dato titulo="Errores">
            {contexto.errores.length === 0 ? (
              "Ninguno"
            ) : (
              <ul className="m-0 list-none p-0">
                {contexto.errores.map((e, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: lista fija de solo lectura
                  <li key={i} className="mb-1 last:mb-0">
                    {e.mensaje}
                    <span className="block font-mono text-xs text-texto-3">
                      {e.donde}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Dato>
        </dl>
        <FormularioAbm
          accion={responderReporte.bind(null, reporte.id)}
          campos={[
            ["estado", ESTADO],
            ["respuesta", RESPUESTA],
          ]}
          elegibles={{}}
          inicial={{
            escrito: {
              estado: reporte.estado,
              respuesta: reporte.respuesta ?? "",
            },
            errores: {},
          }}
          enviar={{ texto: "Guardar", variante: "primario" }}
          rutaAlCancelar={rutaAlCerrar}
        />
      </div>
    </Ventana>
  );
}
