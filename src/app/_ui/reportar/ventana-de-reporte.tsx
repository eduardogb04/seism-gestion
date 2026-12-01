"use client";

/**
 * La ventana de «Reportar un problema» (R16): centrada, encima de lo que haya
 * en pantalla (que queda como estaba). Vive en el layout raíz y se abre con el
 * evento de `reportar.ts`, que ya trae la captura sacada. Funciona en celular.
 */

import { ImagePlus, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { enviarReporte } from "../../reportes/acciones.ts";
import { Boton } from "../boton.tsx";
import { CampoTextoLargo } from "../campo-texto.tsx";
import { cn } from "../cn.ts";
import { Enlace } from "../enlace-next.ts";
import { instalarCapturaDeErrores } from "./errores-del-navegador.ts";
import {
  contextoDelNavegador,
  EVENTO_REPORTAR,
  type PedidoDeReporte,
  reducirImagen,
} from "./reportar.ts";

type Tipo = "problema" | "sugerencia" | "duda";
type Urgencia = "frena" | "molesta";

const TIPOS: readonly { valor: Tipo; texto: string; ayuda: string }[] = [
  {
    valor: "problema",
    texto: "Algo no anda",
    ayuda: "Qué hiciste, qué esperabas y qué pasó.",
  },
  {
    valor: "sugerencia",
    texto: "Sugerencia",
    ayuda: "Qué te gustaría que hiciera o cambiara, y para qué.",
  },
  {
    valor: "duda",
    texto: "Duda",
    ayuda: "Qué no sabés cómo hacer o no se entiende.",
  },
];

const URGENCIAS: readonly { valor: Urgencia; texto: string }[] = [
  { valor: "frena", texto: "Me frena" },
  { valor: "molesta", texto: "Molesta pero sigo" },
];

const SEGMENTO =
  "presionable inline-flex h-9 flex-1 cursor-pointer items-center justify-center rounded-control border px-2 text-sm font-medium pointer-coarse:h-11";
const ELEGIDO = "border-acento bg-acento-suave text-acento";
const SIN_ELEGIR =
  "border-borde-control bg-superficie text-texto-2 hover:bg-superficie-2";

/** La pantalla donde estaba: la ruta y el título de lo que se ve. */
function pantallaActual(): { ruta: string; titulo: string } {
  const titulo =
    document.querySelector("main h1")?.textContent?.trim() || document.title;
  return {
    ruta: `${window.location.pathname}${window.location.search}`,
    titulo,
  };
}

export function VentanaDeReporte() {
  const dialogo = useRef<HTMLDialogElement>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const idDelTitulo = useId();
  const [abierta, setAbierta] = useState(false);
  const [codigoDeError, setCodigoDeError] = useState<string | null>(null);
  const [tipo, setTipo] = useState<Tipo>("problema");
  const [urgencia, setUrgencia] = useState<Urgencia | null>(null);
  const [texto, setTexto] = useState("");
  const [imagen, setImagen] = useState<Blob | null>(null);
  const [vista, setVista] = useState<string | null>(null);
  const [adjuntar, setAdjuntar] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviado, setEnviado] = useState(false);

  useEffect(() => {
    instalarCapturaDeErrores();
    const abrir = (evento: Event) => {
      const { captura, codigoDeError: codigo } = (
        evento as CustomEvent<PedidoDeReporte>
      ).detail;
      setCodigoDeError(codigo);
      setTipo("problema");
      setUrgencia(null);
      setTexto("");
      setImagen(captura);
      setAdjuntar(captura !== null);
      setError(null);
      setEnviado(false);
      setEnviando(false);
      setAbierta(true);
    };
    window.addEventListener(EVENTO_REPORTAR, abrir);
    return () => window.removeEventListener(EVENTO_REPORTAR, abrir);
  }, []);

  useEffect(() => {
    if (abierta && dialogo.current !== null && !dialogo.current.open) {
      dialogo.current.showModal();
    }
  }, [abierta]);

  useEffect(() => {
    if (imagen === null) {
      setVista(null);
      return;
    }
    const url = URL.createObjectURL(imagen);
    setVista(url);
    return () => URL.revokeObjectURL(url);
  }, [imagen]);

  const tomarImagen = async (origen: Blob) => {
    try {
      setImagen(await reducirImagen(origen));
      setAdjuntar(true);
      setError(null);
    } catch {
      setError("No pude leer esa imagen. Probá con un JPG o un PNG.");
    }
  };

  const enviar = async () => {
    if (texto.trim() === "") {
      setError("Contanos qué pasó.");
      return;
    }
    setEnviando(true);
    setError(null);
    const { ruta, titulo } = pantallaActual();
    const datos = new FormData();
    datos.set("tipo", tipo);
    datos.set("texto", texto);
    datos.set("urgencia", tipo === "problema" ? (urgencia ?? "") : "");
    datos.set("ruta", ruta);
    datos.set("tituloPantalla", titulo);
    datos.set("contexto", JSON.stringify(contextoDelNavegador(codigoDeError)));
    if (adjuntar && imagen !== null) {
      const esPng = imagen.type === "image/png";
      datos.set(
        "archivo",
        new File([imagen], esPng ? "captura.png" : "captura.jpg", {
          type: esPng ? "image/png" : "image/jpeg",
        }),
      );
    }
    try {
      const resultado = await enviarReporte(datos);
      if (resultado.ok) {
        setEnviado(true);
      } else {
        setError(resultado.mensaje);
      }
    } catch {
      setError("No se pudo mandar. Probá de nuevo en un momento.");
    } finally {
      setEnviando(false);
    }
  };

  if (!abierta) {
    return null;
  }
  const ayuda = TIPOS.find(({ valor }) => valor === tipo)?.ayuda ?? "";
  return (
    <dialog
      ref={dialogo}
      aria-labelledby={idDelTitulo}
      className="ventana ventana-centrada"
      onClose={() => setAbierta(false)}
      onPaste={(evento) => {
        const pegada = [...evento.clipboardData.files].find((f) =>
          f.type.startsWith("image/"),
        );
        if (pegada !== undefined) {
          evento.preventDefault();
          void tomarImagen(pegada);
        }
      }}
      {...{ closedby: "any" }}
    >
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-borde bg-superficie/90 px-5 backdrop-blur-sm">
        <h2
          id={idDelTitulo}
          className="m-0 truncate text-base font-semibold tracking-tight"
        >
          Reportar un problema o sugerencia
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
      {enviado ? (
        <div className="flex flex-col gap-4 px-5 pt-5 pb-6">
          <p className="m-0 text-base font-medium">¡Gracias!</p>
          <p className="m-0 text-texto-2">
            Lo podés seguir en{" "}
            <Enlace
              href="/reportes/mios"
              onClick={() => dialogo.current?.close()}
            >
              Mis reportes
            </Enlace>
            .
          </p>
          <div className="flex justify-end">
            <Boton
              variante="primario"
              type="button"
              onClick={() => dialogo.current?.close()}
            >
              Listo
            </Boton>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4 px-5 pt-5 pb-6">
          {codigoDeError === null ? null : (
            <p className="m-0 rounded-control bg-superficie-2 px-3 py-2 text-[13px] text-texto-2">
              Viene de la pantalla de error{" "}
              <strong className="font-mono">{codigoDeError}</strong>.
            </p>
          )}
          <fieldset className="m-0 flex min-w-0 gap-2 border-0 p-0">
            <legend className="sr-only">Tipo de reporte</legend>
            {TIPOS.map(({ valor, texto: t }) => (
              <button
                key={valor}
                type="button"
                aria-pressed={tipo === valor}
                onClick={() => setTipo(valor)}
                className={cn(SEGMENTO, tipo === valor ? ELEGIDO : SIN_ELEGIR)}
              >
                {t}
              </button>
            ))}
          </fieldset>
          <div className="flex flex-col gap-1.5">
            <CampoTextoLargo
              etiqueta="Qué pasó"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              maxLength={4000}
              rows={5}
              data-autofocus
            />
            <p className="m-0 text-[13px] text-texto-3">{ayuda}</p>
          </div>
          {tipo === "problema" ? (
            <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
              <legend className="mb-1.5 p-0 text-[13px] leading-[18px] font-medium">
                Urgencia{" "}
                <span className="font-normal text-texto-3">opcional</span>
              </legend>
              <div className="flex gap-2">
                {URGENCIAS.map(({ valor, texto: t }) => (
                  <button
                    key={valor}
                    type="button"
                    aria-pressed={urgencia === valor}
                    onClick={() =>
                      setUrgencia(urgencia === valor ? null : valor)
                    }
                    className={cn(
                      SEGMENTO,
                      urgencia === valor ? ELEGIDO : SIN_ELEGIR,
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </fieldset>
          ) : null}
          <div className="flex flex-col gap-2">
            {vista === null ? (
              <p className="m-0 text-[13px] text-texto-3">
                Sin captura de pantalla.
              </p>
            ) : (
              <>
                {/* biome-ignore lint/performance/noImgElement: vista previa local de una imagen en memoria */}
                <img
                  src={vista}
                  alt="Captura de la pantalla"
                  className={cn(
                    "max-h-44 w-full rounded-control border border-borde object-contain object-top",
                    !adjuntar && "opacity-40",
                  )}
                />
                <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm">
                  <input
                    type="checkbox"
                    checked={adjuntar}
                    onChange={(e) => setAdjuntar(e.target.checked)}
                    className="size-4 shrink-0 cursor-pointer rounded-[4px]"
                  />
                  Adjuntar captura
                </label>
              </>
            )}
            <div>
              <Boton
                variante="fantasma"
                type="button"
                onClick={() => archivo.current?.click()}
              >
                <ImagePlus aria-hidden="true" />
                Pegar o subir otra
              </Boton>
              <input
                ref={archivo}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const elegida = e.target.files?.[0];
                  e.target.value = "";
                  if (elegida !== undefined) {
                    void tomarImagen(elegida);
                  }
                }}
              />
              <p className="m-0 mt-1 text-xs text-texto-3">
                También podés pegar una imagen con Ctrl V.
              </p>
            </div>
          </div>
          {error === null ? null : (
            <p role="alert" className="m-0 text-[13px] text-peligro">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Boton
              variante="secundario"
              type="button"
              onClick={() => dialogo.current?.close()}
            >
              Cancelar
            </Boton>
            <Boton
              variante="primario"
              type="button"
              cargando={enviando}
              onClick={() => void enviar()}
            >
              {enviando ? "Enviando…" : "Enviar"}
            </Boton>
          </div>
        </div>
      )}
    </dialog>
  );
}
