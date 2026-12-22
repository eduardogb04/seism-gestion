"use client";

/**
 * Una lista de filas en línea dentro de un formulario (B1): las retenciones de
 * un cobro y las líneas del desglose de un egreso. Cada fila manda sus
 * controles como `<prefijo>.<n>.<campo>` (`retencion.0.importe`); el caso de
 * uso las vuelve a juntar con `filasEscritas`. Una fila lleva: un selector
 * (el tipo o el concepto), su jurisdicción si el elegido la pide, el importe
 * y, si corresponde, el número del certificado y su PDF.
 */

import { Plus, ScanText, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { filasEscritas } from "../../casos-uso/compartido/filas-escritas.ts";
import { leerCertificado } from "../ia/acciones.ts";
import { EVENTO_DE_FILAS } from "../ia/lector-de-comprobante.tsx";
import { prepararDocumento } from "../ia/preparar-documento.ts";
import { adjuntarArchivo } from "../ia/rellenar.ts";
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

/** Lo que dejó «Leer certificado» en una fila: avisos de la lectura, o por qué falló. */
type Lectura = {
  readonly leyendo: boolean;
  readonly avisos: readonly string[];
  readonly error: string | null;
  readonly costoUsd: string | null;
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
  lector,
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
  /** Con esto, cada fila con certificado ofrece «Leer certificado» (A1): la factura que se cobra. */
  readonly lector?: { readonly facturaId: string };
}) {
  const errores = useErroresDelFormulario();
  const escrito = useEscritoEnVivo();
  const [filas, setFilas] = useState<readonly Fila[]>(() => {
    const { filas: escritas } = filasEscritas(escrito, prefijo);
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
  const [lecturas, setLecturas] = useState<Readonly<Record<number, Lectura>>>(
    {},
  );
  const conjunto = useRef<HTMLFieldSetElement>(null);
  const entradas = useRef(new Map<number, HTMLInputElement>());

  // Al volver de la acción con errores, React reinicia el formulario y los
  // selectores quedan en blanco aunque el estado tenga el concepto: un render
  // más los vuelve a mostrar con lo elegido.
  useEffect(() => {
    if (Object.keys(errores).length > 0) {
      setFilas((previas) => [...previas]);
    }
  }, [errores]);

  // El lector de comprobantes (A1) le pasa el desglose leído por un evento del formulario.
  useEffect(() => {
    const formulario = conjunto.current?.closest("form");
    const alLlegar = (evento: Event) => {
      const { detail } = evento as CustomEvent<{
        prefijo: string;
        filas: readonly {
          concepto: string;
          jurisdiccion: string;
          importe: string;
        }[];
      }>;
      if (detail.prefijo !== prefijo) {
        return;
      }
      setFilas(
        detail.filas.map((fila, clave) => ({
          clave,
          selector: fila.concepto,
          jurisdiccion: fila.jurisdiccion,
          importe: fila.importe,
          certificado: "",
        })),
      );
    };
    formulario?.addEventListener(EVENTO_DE_FILAS, alLlegar);
    return () => formulario?.removeEventListener(EVENTO_DE_FILAS, alLlegar);
  }, [prefijo]);

  const leer = async (clave: number, posicion: number, archivo: File) => {
    if (lector === undefined) {
      return;
    }
    const ver = (cambio: Partial<Lectura>) =>
      setLecturas((previas) => ({
        ...previas,
        [clave]: {
          leyendo: false,
          avisos: [],
          error: null,
          costoUsd: null,
          ...previas[clave],
          ...cambio,
        },
      }));
    ver({ leyendo: true, avisos: [], error: null, costoUsd: null });
    try {
      const { imagenes } = await prepararDocumento(archivo);
      const datos = new FormData();
      imagenes.forEach((imagen, i) => {
        datos.append("imagen", imagen, `pagina-${i + 1}.jpg`);
      });
      datos.append("facturaId", lector.facturaId);
      const lectura = await leerCertificado(datos);
      if (!lectura.ok) {
        ver({ leyendo: false, error: lectura.mensaje });
        return;
      }
      const { tipo, jurisdiccion, certificado, importe } = lectura.campos;
      cambiar(clave, {
        ...(tipo === undefined ? {} : { selector: tipo }),
        jurisdiccion: jurisdiccion ?? "",
        ...(importe === undefined ? {} : { importe }),
        ...(certificado === undefined ? {} : { certificado }),
      });
      const formulario = conjunto.current?.closest("form");
      if (formulario !== null && formulario !== undefined) {
        // La fila ya existe en el DOM; el archivo leído queda como su PDF.
        adjuntarArchivo(formulario, nombre(posicion, "archivo"), archivo);
      }
      ver({
        leyendo: false,
        avisos: [
          ...lectura.avisos,
          ...(lectura.dudosos.length > 0
            ? ["Revisá lo que no se pudo leer bien antes de cobrar."]
            : []),
        ],
        costoUsd: lectura.costoUsd,
      });
    } catch {
      ver({
        leyendo: false,
        error: "No se pudo leer el archivo. Cargá los datos a mano.",
      });
    }
  };
  const cambiar = (clave: number, cambio: Partial<Fila>) =>
    setFilas((previas) =>
      previas.map((fila) =>
        fila.clave === clave ? { ...fila, ...cambio } : fila,
      ),
    );
  const nombre = (posicion: number, campo: string) =>
    `${prefijo}.${posicion}.${campo}`;
  return (
    <fieldset
      ref={conjunto}
      className="mt-4 flex flex-col gap-2"
      data-filas={prefijo}
    >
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
                {lector === undefined ? null : (
                  <>
                    <input
                      ref={(elemento) => {
                        if (elemento === null) {
                          entradas.current.delete(fila.clave);
                        } else {
                          entradas.current.set(fila.clave, elemento);
                        }
                      }}
                      type="file"
                      accept="image/*,application/pdf"
                      aria-label={`Certificado a leer ${posicion + 1}`}
                      className="sr-only"
                      tabIndex={-1}
                      onChange={(evento) => {
                        const archivo = evento.target.files?.[0];
                        if (archivo !== undefined) {
                          void leer(fila.clave, posicion, archivo);
                        }
                        evento.target.value = "";
                      }}
                    />
                    <Boton
                      variante="secundario"
                      type="button"
                      cargando={lecturas[fila.clave]?.leyendo === true}
                      onClick={() => entradas.current.get(fila.clave)?.click()}
                    >
                      <ScanText aria-hidden="true" />
                      {lecturas[fila.clave]?.leyendo === true
                        ? "Leyendo…"
                        : "Leer certificado"}
                    </Boton>
                  </>
                )}
              </div>
            ) : null}
            {lecturas[fila.clave]?.error == null ? null : (
              <p role="alert" className="text-[13px] text-peligro">
                {lecturas[fila.clave]?.error}
              </p>
            )}
            {(lecturas[fila.clave]?.avisos ?? []).map((aviso) => (
              <p key={aviso} className="text-[13px] text-aviso">
                {aviso}
              </p>
            ))}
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
