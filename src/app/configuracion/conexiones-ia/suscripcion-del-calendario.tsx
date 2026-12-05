"use client";

import { useState, useTransition } from "react";
import { Boton } from "../../_ui/boton.tsx";
import { Confirmar } from "../../servicios/[id]/_molde/confirmar.tsx";
import {
  cortarEnlaceDelCalendario,
  generarEnlaceDelCalendario,
} from "./acciones-de-calendario.ts";
import { CopiarUrl } from "./copiar-url.tsx";

/** Los botones de la sección: generar (con la dirección a la vista solo ahora) y cortar. */
export function SuscripcionDelCalendario({
  activa,
}: {
  readonly activa: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generando, empezar] = useTransition();

  const generar = () =>
    empezar(async () => {
      const resultado = await generarEnlaceDelCalendario();
      setError(resultado.ok ? null : resultado.mensaje);
      setUrl(resultado.ok ? resultado.url : null);
    });

  return (
    <div className="flex flex-col gap-3">
      {url === null ? null : (
        <div className="flex flex-col gap-1.5">
          <CopiarUrl url={url} />
          <p className="m-0 text-[13px] text-texto-3">
            Copialo ahora: por seguridad no se vuelve a mostrar.
          </p>
        </div>
      )}
      {error === null ? null : (
        <p className="m-0 text-[13px] text-peligro" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {activa ? (
          <Confirmar
            titulo="¿Generar un enlace nuevo?"
            texto="El enlace anterior deja de andar: vas a tener que pegar el nuevo en tu calendario."
            textoDeAccion="Generar uno nuevo"
            peligro={false}
            accion={generar}
          >
            {(abrir) => (
              <Boton
                variante="secundario"
                type="button"
                onClick={abrir}
                disabled={generando}
              >
                Generar uno nuevo
              </Boton>
            )}
          </Confirmar>
        ) : (
          <Boton
            variante="primario"
            type="button"
            onClick={generar}
            disabled={generando}
          >
            Generar enlace
          </Boton>
        )}
        {activa ? (
          <Confirmar
            titulo="¿Cortar el enlace?"
            texto="Tu calendario deja de actualizarse ya mismo. Podés generar otro cuando quieras."
            textoDeAccion="Cortar"
            accion={cortarEnlaceDelCalendario}
          >
            {(abrir) => (
              <Boton variante="discreto" type="button" onClick={abrir}>
                Cortar enlace
              </Boton>
            )}
          </Confirmar>
        ) : null}
      </div>
    </div>
  );
}
