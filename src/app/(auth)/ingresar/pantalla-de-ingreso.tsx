/**
 * El marco de las pantallas de entrada (R14): pantalla completa con un fondo
 * suave hecho con los colores del tema (claro y oscuro), y una tarjeta
 * centrada de unos 400 px con el logo en su placa clara, como en la barra
 * lateral. Lo usan `/ingresar` y `/ingresar/error`.
 */

import type { ReactNode } from "react";

const FONDO = {
  backgroundImage: [
    "radial-gradient(60rem 36rem at 50% -8%, color-mix(in oklab, var(--color-acento) 13%, transparent), transparent 70%)",
    "radial-gradient(40rem 28rem at 105% 105%, color-mix(in oklab, var(--color-acento) 8%, transparent), transparent 70%)",
  ].join(", "),
};

export function PantallaDeIngreso({
  titulo,
  bajada,
  children,
  pie,
}: {
  readonly titulo: string;
  readonly bajada: string;
  readonly children: ReactNode;
  readonly pie?: ReactNode;
}) {
  return (
    <div
      style={FONDO}
      className="grid min-h-dvh place-items-center bg-fondo px-4 py-10"
    >
      <main className="aparece flex w-full max-w-[400px] flex-col items-center gap-6 rounded-tarjeta border border-borde bg-superficie px-6 py-8 text-center shadow-flota sm:px-8 sm:py-10">
        <span className="grid place-items-center rounded-[10px] bg-placa px-4 py-3 shadow-[0_0_0_1px_var(--color-borde)]">
          {/* biome-ignore lint/performance/noImgElement: logo estático */}
          <img
            src="/logo-seism.png"
            alt="SeisM"
            className="h-10 w-auto max-w-[220px]"
          />
        </span>
        <div className="flex flex-col gap-2">
          <h1 className="m-0 text-[22px] leading-7 font-semibold tracking-tight text-balance">
            {titulo}
          </h1>
          <p className="m-0 text-texto-2 text-balance">{bajada}</p>
        </div>
        <div className="flex w-full flex-col gap-3">{children}</div>
        {pie === undefined ? null : (
          <p className="m-0 text-[13px] text-texto-3 text-balance">{pie}</p>
        )}
      </main>
    </div>
  );
}

/** El logo «G» de Google, con sus cuatro colores oficiales (`--google-*` en `globales.css`: son los mismos en los dos temas). */
export function LogoDeGoogle() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 48 48"
      className="size-[18px] shrink-0"
      focusable="false"
    >
      <path
        style={{ fill: "var(--google-rojo)" }}
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        style={{ fill: "var(--google-azul)" }}
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        style={{ fill: "var(--google-amarillo)" }}
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        style={{ fill: "var(--google-verde)" }}
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}
