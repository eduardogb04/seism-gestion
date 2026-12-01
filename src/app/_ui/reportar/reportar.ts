/**
 * Abrir «Reportar un problema» desde cualquier lado (R16): saca la captura de
 * la pantalla **antes** de abrir la ventana, y le avisa a la ventana (montada
 * en el layout raíz) por un evento, como la paleta.
 */

import { erroresRecientes } from "./errores-del-navegador.ts";

export const EVENTO_REPORTAR = "seism:reportar";

export type PedidoDeReporte = {
  /** La imagen de la pantalla; `null` si no se pudo sacar. */
  readonly captura: Blob | null;
  /** El código de la pantalla de error de donde viene, si viene de una. */
  readonly codigoDeError: string | null;
};

const ANCHO_MAXIMO = 1600;
const CALIDAD = 0.8;

/** La pantalla tal como se ve (las ventanas abiertas salen), en JPEG y de hasta 1600 px de ancho. */
async function capturarPantalla(): Promise<Blob | null> {
  try {
    const { domToBlob } = await import("modern-screenshot");
    const ancho = window.innerWidth;
    const alto = window.innerHeight;
    return await domToBlob(document.body, {
      type: "image/jpeg",
      quality: CALIDAD,
      scale: Math.min(1, ANCHO_MAXIMO / ancho),
      width: ancho,
      height: alto,
      backgroundColor: getComputedStyle(document.body).backgroundColor,
      style: {
        transform: `translate(${-window.scrollX}px, ${-window.scrollY}px)`,
        transformOrigin: "top left",
      },
      // Lo que se está cerrando (menús flotantes) no debe salir en la imagen.
      filter: (nodo) =>
        !(
          nodo instanceof Element &&
          nodo.hasAttribute("data-radix-popper-content-wrapper")
        ),
    });
  } catch {
    return null;
  }
}

export async function reportarProblema(codigoDeError?: string): Promise<void> {
  const captura = await capturarPantalla();
  const pedido: PedidoDeReporte = {
    captura,
    codigoDeError: codigoDeError ?? null,
  };
  window.dispatchEvent(new CustomEvent(EVENTO_REPORTAR, { detail: pedido }));
}

/** Lo que el navegador sabe de sí mismo y de la pantalla (sin la versión: la pone el servidor). */
export function contextoDelNavegador(codigoDeError: string | null) {
  const sistema =
    (navigator as Navigator & { userAgentData?: { platform?: string } })
      .userAgentData?.platform ?? navigator.platform;
  return {
    navegador: navigator.userAgent,
    sistema,
    pantalla: `${window.innerWidth}×${window.innerHeight}`,
    tema: `${document.documentElement.dataset.tema ?? "sistema"}${
      window.matchMedia("(prefers-color-scheme: dark)").matches
        ? " (el sistema es oscuro)"
        : ""
    }`,
    celular:
      window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 640,
    errores: erroresRecientes(),
    codigoDeError,
  };
}

/** Achica una imagen pegada o subida: JPEG de hasta 1600 px de ancho (una foto del celular pesa mucho). */
export async function reducirImagen(imagen: Blob): Promise<Blob> {
  const mapa = await createImageBitmap(imagen);
  const escala = Math.min(1, ANCHO_MAXIMO / mapa.width);
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.round(mapa.width * escala);
  lienzo.height = Math.round(mapa.height * escala);
  const dibujo = lienzo.getContext("2d");
  if (dibujo === null) {
    return imagen;
  }
  dibujo.fillStyle = getComputedStyle(document.body).backgroundColor;
  dibujo.fillRect(0, 0, lienzo.width, lienzo.height);
  dibujo.drawImage(mapa, 0, 0, lienzo.width, lienzo.height);
  mapa.close();
  return new Promise((resolver) =>
    lienzo.toBlob((blob) => resolver(blob ?? imagen), "image/jpeg", CALIDAD),
  );
}
