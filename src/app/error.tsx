"use client";

/**
 * Lo que se ve cuando una pantalla falla sin que nadie lo haya previsto (R16):
 * reintentar, o contar qué se estaba haciendo (la ventana lleva el código).
 */

import { Boton } from "./_ui/boton.tsx";
import { BotonDeError } from "./_ui/reportar/boton-de-error.tsx";

export default function ErrorDeLaPantalla({
  error,
  reset,
}: {
  readonly error: Error & { digest?: string };
  readonly reset: () => void;
}) {
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 px-4 py-16">
      <h1 className="m-0 text-[24px] leading-8 font-semibold tracking-tight">
        Algo salió mal
      </h1>
      <p className="m-0 text-texto-2">
        La pantalla no pudo dibujarse. Probá de nuevo y, si sigue, contanos qué
        estabas haciendo.
      </p>
      <div className="flex flex-wrap gap-2">
        <Boton variante="primario" type="button" onClick={reset}>
          Reintentar
        </Boton>
        {error.digest === undefined ? (
          <BotonDeError />
        ) : (
          <BotonDeError codigo={error.digest} />
        )}
      </div>
    </main>
  );
}
