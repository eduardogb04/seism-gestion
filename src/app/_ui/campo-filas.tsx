"use client";

/**
 * Una lista de filas en línea dentro de un formulario (B1): las retenciones de
 * un cobro y las líneas del desglose de un egreso. Cada fila manda sus
 * controles como `<prefijo>.<n>.<campo>` (`retencion.0.importe`); el caso de
 * uso las vuelve a juntar con `filasEscritas`. Una fila lleva: un selector
 * (el tipo o el concepto), su jurisdicción si el elegido la pide, el importe
 * y, si corresponde, el número del certificado y su PDF.
 */

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { filasEscritas } from "../../casos-uso/compartido/filas-escritas.ts";
import { Boton } from "./boton.tsx";
import { CLASES_DE_CONTROL, ErrorDeCampo } from "./campo-texto.tsx";
import { cn } from "./cn.ts";
import {
  useErroresDelFormulario,
  useEscritoEnVivo,
} from "./formulario-abm.tsx";

type Opcion = { readonly valor: string; readonly etiqueta: string };

type Fila = {
  readonly clave: number;
  readonly selector: string;
  readonly jurisdiccion: string;
  readonly importe: string;
  readonly certificado: string;
};

/** El error de un campo general del formulario (no de una fila): la suma del desglose que no cierra. */
export function ErrorGeneral({ campo }: { readonly campo: string }) {
  const errores = useErroresDelFormulario();
  const error = errores[campo];
  return error === undefined ? null : (
    <p role="alert" data-error-de-campo className="text-[13px] text-peligro">
      {error}
    </p>
  );
}

const CLASES_SELECT = cn(CLASES_DE_CONTROL, "cursor-pointer");

export function CampoFilas({
  prefijo,
  titulo,
  campoSelector,
  etiquetaSelector,
  opciones,
  conJurisdiccion,
  jurisdicciones,
  conCertificado,
  agregar,
  inicial = [],
}: {
  /** `retencion` o `linea`. */
  readonly prefijo: string;
  readonly titulo: string;
  /** El nombre del selector de cada fila: `tipo` o `concepto`. */
  readonly campoSelector: string;
  readonly etiquetaSelector: string;
  readonly opciones: readonly Opcion[];
  /** Los valores del selector que piden jurisdicción. */
  readonly conJurisdiccion: readonly string[];
  readonly jurisdicciones: readonly Opcion[];
  /** Cada fila lleva el número de su certificado y su PDF. */
  readonly conCertificado: boolean;
  readonly agregar: string;
  /** Filas ya cargadas (el detalle de un egreso). */
  readonly inicial?: readonly {
    readonly selector: string;
    readonly jurisdiccion: string;
    readonly importe: string;
  }[];
}) {
  const errores = useErroresDelFormulario();
  const escrito = useEscritoEnVivo();
  const [filas, setFilas] = useState<readonly Fila[]>(() => {
    const escritas = filasEscritas(escrito, prefijo);
    const base =
      escritas.length > 0
        ? escritas.map(({ campos }) => ({
            selector: campos[campoSelector] ?? "",
            jurisdiccion: campos.jurisdiccion ?? "",
            importe: campos.importe ?? "",
            certificado: campos.certificado ?? "",
          }))
        : inicial.map((fila) => ({ ...fila, certificado: "" }));
    return base.map((fila, clave) => ({ clave, ...fila }));
  });
  const cambiar = (clave: number, cambio: Partial<Fila>) =>
    setFilas((previas) =>
      previas.map((fila) =>
        fila.clave === clave ? { ...fila, ...cambio } : fila,
      ),
    );
  const nombre = (posicion: number, campo: string) =>
    `${prefijo}.${posicion}.${campo}`;
  return (
    <fieldset className="mt-4 flex flex-col gap-2" data-filas={prefijo}>
      <legend className="mb-1 text-[13px] leading-[18px] font-medium text-texto">
        {titulo}
      </legend>
      {filas.map((fila, posicion) => {
        const pideJurisdiccion = conJurisdiccion.includes(fila.selector);
        return (
          <div
            key={fila.clave}
            className="flex flex-col gap-1.5 rounded-control border border-borde p-2"
          >
            <div className="flex flex-wrap items-start gap-2">
              <select
                name={nombre(posicion, campoSelector)}
                aria-label={`${etiquetaSelector} ${posicion + 1}`}
                value={fila.selector}
                aria-invalid={
                  errores[nombre(posicion, campoSelector)] !== undefined
                }
                onChange={(evento) =>
                  cambiar(fila.clave, { selector: evento.target.value })
                }
                className={cn(CLASES_SELECT, "min-w-40 flex-1")}
              >
                <option value="">{etiquetaSelector}</option>
                {opciones.map(({ valor, etiqueta }) => (
                  <option key={valor} value={valor}>
                    {etiqueta}
                  </option>
                ))}
              </select>
              {pideJurisdiccion ? (
                <select
                  name={nombre(posicion, "jurisdiccion")}
                  aria-label={`Jurisdicción ${posicion + 1}`}
                  value={fila.jurisdiccion}
                  aria-invalid={
                    errores[nombre(posicion, "jurisdiccion")] !== undefined
                  }
                  onChange={(evento) =>
                    cambiar(fila.clave, { jurisdiccion: evento.target.value })
                  }
                  className={cn(CLASES_SELECT, "min-w-40 flex-1")}
                >
                  <option value="">Jurisdicción</option>
                  {jurisdicciones.map(({ valor, etiqueta }) => (
                    <option key={valor} value={valor}>
                      {etiqueta}
                    </option>
                  ))}
                </select>
              ) : null}
              <input
                type="text"
                inputMode="decimal"
                name={nombre(posicion, "importe")}
                aria-label={`Importe ${posicion + 1}`}
                placeholder="Importe"
                value={fila.importe}
                aria-invalid={
                  errores[nombre(posicion, "importe")] !== undefined
                }
                onChange={(evento) =>
                  cambiar(fila.clave, { importe: evento.target.value })
                }
                className={cn(CLASES_DE_CONTROL, "cifras w-32 text-right")}
              />
              <Boton
                variante="fantasma"
                type="button"
                aria-label={`Quitar ${posicion + 1}`}
                onClick={() =>
                  setFilas((previas) =>
                    previas.filter(({ clave }) => clave !== fila.clave),
                  )
                }
              >
                <X aria-hidden="true" />
              </Boton>
            </div>
            {conCertificado ? (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  name={nombre(posicion, "certificado")}
                  aria-label={`Número de certificado ${posicion + 1}`}
                  placeholder="N.º de certificado"
                  value={fila.certificado}
                  aria-invalid={
                    errores[nombre(posicion, "certificado")] !== undefined
                  }
                  onChange={(evento) =>
                    cambiar(fila.clave, { certificado: evento.target.value })
                  }
                  className={cn(CLASES_DE_CONTROL, "min-w-40 flex-1")}
                />
                <input
                  type="file"
                  name={nombre(posicion, "archivo")}
                  aria-label={`PDF del certificado ${posicion + 1}`}
                  accept="application/pdf,image/*"
                  className="min-w-0 flex-1 text-[13px] text-texto-2"
                />
              </div>
            ) : null}
            {[
              campoSelector,
              "jurisdiccion",
              "importe",
              "certificado",
              "archivo",
            ].map((campo) => (
              <ErrorDeCampo
                key={campo}
                id={`${prefijo}-${posicion}-${campo}`}
                error={errores[nombre(posicion, campo)]}
              />
            ))}
          </div>
        );
      })}
      <div>
        <Boton
          variante="secundario"
          type="button"
          onClick={() =>
            setFilas((previas) => [
              ...previas,
              {
                clave: Math.max(-1, ...previas.map(({ clave }) => clave)) + 1,
                selector: "",
                jurisdiccion: "",
                importe: "",
                certificado: "",
              },
            ])
          }
        >
          <Plus aria-hidden="true" />
          {agregar}
        </Boton>
      </div>
    </fieldset>
  );
}
