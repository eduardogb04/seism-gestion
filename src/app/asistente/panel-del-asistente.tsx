"use client";

/**
 * El panel «Asistente» (A2): un chat lateral (en el celular, a pantalla
 * completa) que se abre con el ícono de la barra, con Ctrl+J o desde Ctrl K.
 * Todo lo que dice el asistente se muestra como texto plano; los únicos
 * enlaces son los que arma el sistema. Para escribir en el sistema el
 * asistente solo *propone*: acá están los botones Sí / Corregir / Cancelar.
 */

import { Bot, Paperclip, Plus, SendHorizontal, X } from "lucide-react";
import { useRouter } from "next/navigation.js";
import { useCallback, useEffect, useRef, useState } from "react";
import type { VistaDeMensaje } from "../../casos-uso/asistente/asistente.ts";
import { Boton } from "../_ui/boton.tsx";
import { cn } from "../_ui/cn.ts";
import { Enlace } from "../_ui/enlace-next.ts";
import { prepararDocumento } from "../ia/preparar-documento.ts";
import {
  adjuntarAlAsistente,
  cancelarPropuesta,
  cargarAsistente,
  confirmarPropuesta,
  enviarAlAsistente,
} from "./acciones.ts";

export const EVENTO_ABRIR_ASISTENTE = "seism:asistente";

/** Abre el panel desde cualquier botón. */
export function abrirAsistente() {
  window.dispatchEvent(new Event(EVENTO_ABRIR_ASISTENTE));
}

type Adjunto = { readonly id: string; readonly nombre: string };

export function PanelDelAsistente() {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [mensajes, setMensajes] = useState<readonly VistaDeMensaje[]>([]);
  const [conversacionId, setConversacionId] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [adjunto, setAdjunto] = useState<Adjunto | null>(null);
  const [trabajando, setTrabajando] = useState<
    null | "pensando" | "adjuntando" | "confirmando"
  >(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const cargado = useRef(false);
  const campo = useRef<HTMLTextAreaElement>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const final = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const abrir = () => setAbierto(true);
    const teclas = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setAbierto((a) => !a);
      } else if (e.key === "Escape") {
        setAbierto(false);
      }
    };
    window.addEventListener(EVENTO_ABRIR_ASISTENTE, abrir);
    window.addEventListener("keydown", teclas);
    return () => {
      window.removeEventListener(EVENTO_ABRIR_ASISTENTE, abrir);
      window.removeEventListener("keydown", teclas);
    };
  }, []);

  useEffect(() => {
    if (!abierto) {
      return;
    }
    if (!cargado.current) {
      cargado.current = true;
      void cargarAsistente().then((previa) => {
        setMensajes(previa.mensajes);
        setConversacionId(previa.conversacionId);
      });
    }
    setTimeout(() => campo.current?.focus(), 50);
  }, [abierto]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: baja al último mensaje cuando llega uno
  useEffect(() => {
    final.current?.scrollIntoView({ block: "end" });
  }, [mensajes, trabajando]);

  const aplicar = useCallback(
    (resultado: Awaited<ReturnType<typeof enviarAlAsistente>>) => {
      if (resultado.ok) {
        setMensajes(resultado.mensajes);
        setConversacionId(resultado.conversacionId);
        setAviso(null);
      } else {
        setAviso(resultado.mensaje);
        if (resultado.conversacionId !== null) {
          setConversacionId(resultado.conversacionId);
        }
      }
    },
    [],
  );

  async function enviar() {
    const limpio = texto.trim();
    if (limpio === "" || trabajando !== null) {
      return;
    }
    setTrabajando("pensando");
    setMensajes((m) => [
      ...m,
      {
        id: `local-${m.length}`,
        rol: "persona",
        texto: limpio,
        adjunto: adjunto?.nombre ?? null,
        propuesta: null,
        enlace: null,
      },
    ]);
    setTexto("");
    const enviado = adjunto;
    setAdjunto(null);
    try {
      aplicar(
        await enviarAlAsistente(conversacionId, limpio, enviado?.id ?? null),
      );
    } catch {
      setAviso("No se pudo hablar con el asistente. Probá de nuevo.");
    } finally {
      setTrabajando(null);
    }
  }

  async function resolver(
    cual: "confirmar" | "cancelar" | "corregir",
    propuestaId: string,
  ) {
    setTrabajando("confirmando");
    try {
      const resultado =
        cual === "confirmar"
          ? await confirmarPropuesta(propuestaId)
          : await cancelarPropuesta(propuestaId);
      aplicar(resultado);
      if (cual === "confirmar" && resultado.ok) {
        router.refresh();
      }
      if (cual === "corregir") {
        campo.current?.focus();
      }
    } catch {
      setAviso("No se pudo completar. Probá de nuevo.");
    } finally {
      setTrabajando(null);
    }
  }

  async function alElegirArchivo(elegido: File) {
    setTrabajando("adjuntando");
    setAviso(null);
    try {
      const { imagenes, textoQr } = await prepararDocumento(elegido);
      const datos = new FormData();
      datos.append("archivo", elegido, elegido.name);
      imagenes.forEach((imagen, i) => {
        datos.append("imagen", imagen, `pagina-${i + 1}.jpg`);
      });
      if (textoQr !== null) {
        datos.append("qr", textoQr);
      }
      const resultado = await adjuntarAlAsistente(datos);
      if (resultado.ok) {
        setAdjunto({ id: resultado.id, nombre: resultado.nombre });
      } else {
        setAviso(resultado.mensaje);
      }
    } catch {
      setAviso(
        "No pude leer ese archivo. Probá con una foto más clara o un PDF.",
      );
    } finally {
      setTrabajando(null);
      if (archivo.current !== null) {
        archivo.current.value = "";
      }
    }
  }

  function nueva() {
    setMensajes([]);
    setConversacionId(null);
    setAdjunto(null);
    setAviso(null);
    setTexto("");
    campo.current?.focus();
  }

  if (!abierto) {
    return null;
  }

  return (
    <aside
      aria-label="Asistente"
      className="fixed inset-0 z-[60] flex flex-col bg-superficie shadow-flota md:inset-y-0 md:right-0 md:left-auto md:w-[440px] md:border-l md:border-borde motion-safe:animate-[aparecer_150ms_ease-out]"
    >
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-borde px-4">
        <Bot aria-hidden="true" className="size-5 text-acento" />
        <h2 className="m-0 text-[15px] font-semibold">Asistente</h2>
        <button
          type="button"
          onClick={nueva}
          className="presionable ml-auto inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-texto-2 hover:bg-superficie-2 hover:text-texto"
        >
          <Plus aria-hidden="true" className="size-3.5" />
          Nueva conversación
        </button>
        <button
          type="button"
          aria-label="Cerrar el asistente"
          onClick={() => setAbierto(false)}
          className="presionable inline-flex size-8 items-center justify-center rounded-md text-texto-3 hover:bg-superficie-2 hover:text-texto"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </header>

      <div
        className="min-h-0 flex-1 overflow-y-auto px-4 py-4"
        aria-live="polite"
      >
        {mensajes.length === 0 ? (
          <div className="mt-8 text-center text-[13px] text-texto-3">
            <p className="m-0 text-texto-2">
              Preguntame por servicios, cobros, pagos o la agenda.
            </p>
            <p className="m-0 mt-2">
              «¿Qué tengo por cobrar?» · «Recordame el viernes llamar a Pilar» ·
              «Tildá el hito … de SRV-2026-007»
            </p>
            <p className="m-0 mt-2">
              Para cambiar algo, te muestro una ficha y vos confirmás.
            </p>
          </div>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {mensajes.map((m) => (
              <li
                key={m.id}
                className={cn(
                  "flex flex-col gap-2",
                  m.rol === "persona" ? "items-end" : "items-start",
                )}
              >
                <div
                  className={cn(
                    "max-w-[88%] rounded-[12px] px-3 py-2 text-[14px] leading-5 whitespace-pre-wrap break-words",
                    m.rol === "persona"
                      ? "bg-acento text-sobre-acento"
                      : "border border-borde bg-superficie-2 text-texto",
                  )}
                >
                  {m.texto}
                  {m.adjunto === null ? null : (
                    <span className="mt-1 flex items-center gap-1 text-xs opacity-80">
                      <Paperclip aria-hidden="true" className="size-3" />
                      {m.adjunto}
                    </span>
                  )}
                </div>
                {m.propuesta === null ? null : (
                  <div className="w-full max-w-[94%] rounded-tarjeta border border-borde-fuerte bg-superficie p-3 shadow-tarjeta">
                    <p className="m-0 text-[14px] font-semibold">
                      {m.propuesta.titulo}
                    </p>
                    <ul className="m-0 mt-1 list-none p-0 text-[13px] text-texto-2">
                      {m.propuesta.lineas.map((linea, n) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: las líneas pueden repetirse
                        <li key={`${n}-${linea}`}>{linea}</li>
                      ))}
                    </ul>
                    {m.propuesta.vigente ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Boton
                          variante={
                            m.propuesta.destructiva ? "peligro" : "primario"
                          }
                          type="button"
                          disabled={trabajando !== null}
                          onClick={() =>
                            m.propuesta &&
                            void resolver("confirmar", m.propuesta.id)
                          }
                        >
                          Sí
                        </Boton>
                        <Boton
                          variante="secundario"
                          type="button"
                          disabled={trabajando !== null}
                          onClick={() =>
                            m.propuesta &&
                            void resolver("corregir", m.propuesta.id)
                          }
                        >
                          Corregir
                        </Boton>
                        <Boton
                          variante="fantasma"
                          type="button"
                          disabled={trabajando !== null}
                          onClick={() =>
                            m.propuesta &&
                            void resolver("cancelar", m.propuesta.id)
                          }
                        >
                          Cancelar
                        </Boton>
                      </div>
                    ) : (
                      <p className="m-0 mt-2 text-xs text-texto-3">
                        {m.propuesta.estado === "confirmada"
                          ? "Confirmada."
                          : m.propuesta.estado === "cancelada"
                            ? "Cancelada."
                            : m.propuesta.estado === "fallida"
                              ? "No se pudo hacer."
                              : "Venció: pedímelo de nuevo."}
                      </p>
                    )}
                  </div>
                )}
                {m.enlace === null ? null : (
                  <Enlace href={m.enlace.ruta} className="text-[13px]">
                    {m.enlace.texto}
                  </Enlace>
                )}
              </li>
            ))}
          </ul>
        )}
        {trabajando === "pensando" || trabajando === "confirmando" ? (
          <p role="status" className="m-0 mt-3 text-[13px] text-texto-3">
            {trabajando === "pensando" ? "Pensando…" : "Un momento…"}
          </p>
        ) : null}
        <div ref={final} />
      </div>

      <footer className="shrink-0 border-t border-borde p-3">
        {aviso === null ? null : (
          <p role="alert" className="m-0 mb-2 text-[13px] text-peligro">
            {aviso}
          </p>
        )}
        {adjunto === null ? null : (
          <p className="m-0 mb-2 flex items-center gap-1.5 text-[13px] text-texto-2">
            <Paperclip aria-hidden="true" className="size-3.5" />
            <span className="truncate">{adjunto.nombre}</span>
            <button
              type="button"
              aria-label="Quitar el adjunto"
              onClick={() => setAdjunto(null)}
              className="ml-auto text-texto-3 hover:text-texto"
            >
              <X aria-hidden="true" className="size-3.5" />
            </button>
          </p>
        )}
        <div className="flex items-end gap-2">
          <input
            ref={archivo}
            type="file"
            accept="image/*,application/pdf"
            aria-label="Archivo para adjuntar"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const elegido = e.target.files?.[0];
              if (elegido !== undefined) {
                void alElegirArchivo(elegido);
              }
            }}
          />
          <button
            type="button"
            title="Adjuntar una factura o comprobante"
            aria-label="Adjuntar un archivo"
            disabled={trabajando !== null}
            onClick={() => archivo.current?.click()}
            className="presionable inline-flex size-10 shrink-0 items-center justify-center rounded-md border border-borde text-texto-2 hover:bg-superficie-2 disabled:opacity-55"
          >
            <Paperclip aria-hidden="true" className="size-4" />
          </button>
          <textarea
            ref={campo}
            value={texto}
            rows={2}
            maxLength={2000}
            placeholder="Escribí tu consulta…"
            aria-label="Mensaje para el asistente"
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void enviar();
              }
            }}
            className="min-h-10 flex-1 resize-none rounded-md border border-borde-control bg-superficie px-3 py-2 text-[14px] outline-none focus:border-acento"
          />
          <button
            type="button"
            aria-label="Enviar"
            disabled={trabajando !== null || texto.trim() === ""}
            onClick={() => void enviar()}
            className="presionable inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-acento text-sobre-acento disabled:opacity-55"
          >
            <SendHorizontal aria-hidden="true" className="size-4" />
          </button>
        </div>
        <p className="m-0 mt-1.5 text-[11px] text-texto-3">
          Ctrl J abre y cierra. La IA propone; nada se guarda sin tu «Sí».
        </p>
      </footer>
    </aside>
  );
}

export function BotonDelAsistente({
  className,
}: {
  readonly className: string;
}) {
  return (
    <button
      type="button"
      onClick={abrirAsistente}
      title="Asistente (Ctrl J)"
      aria-label="Asistente (Ctrl J)"
      className={className}
    >
      <Bot aria-hidden="true" className="size-4" />
    </button>
  );
}
