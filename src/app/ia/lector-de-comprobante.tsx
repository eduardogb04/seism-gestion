"use client";

/**
 * «Leer desde foto o PDF» (A1): elige un archivo (o la cámara en el celular),
 * lo prepara en el navegador (páginas a imagen y búsqueda del QR de ARCA), le
 * pide la lectura al servidor y **solo completa los campos** del formulario de
 * egreso que tiene al lado. No guarda nada: la persona revisa los avisos y los
 * campos marcados y guarda con el botón de siempre.
 *
 * Va en la ventana de alta (`modo="alta"`) y en el detalle fiscal
 * (`modo="detalle"`). En los dos completa también las líneas del desglose de
 * IVA y percepciones (`EVENTO_DE_FILAS`).
 *
 * Mientras lee, sube el **original** con el mecanismo de subidas (el enlace de
 * un solo uso del conector) y deja la subida en el formulario
 * (`EVENTO_DE_ADJUNTO_LEIDO`): se adjunta al guardar, aunque el guardado
 * vuelva antes con errores. En el detalle fiscal, solo si el egreso todavía no
 * tiene comprobante (`adjuntar`).
 */

import { ScanText } from "lucide-react";
import { useRef, useState } from "react";
import type { LecturaDeEgreso } from "../../server/ia/leer-comprobante.ts";
import { EVENTO_DE_ADJUNTO_LEIDO } from "../_ui/adjunto-leido.tsx";
import { AltaEnLinea, type FormularioEnLinea } from "../_ui/alta-en-linea.tsx";
import { Boton } from "../_ui/boton.tsx";
import { crearProveedorEnLinea } from "../egresos/acciones.ts";
import { leerComprobante, pedirSubidaDelLector } from "./acciones.ts";
import { prepararDocumento } from "./preparar-documento.ts";
import { marcarDudoso, ponerValor, valorDe } from "./rellenar.ts";

/** El evento con que el lector le pasa el desglose leído a las filas del formulario. */
export const EVENTO_DE_FILAS = "seism-filas";

const ETIQUETA_DE_CAMPO: Readonly<Record<string, string>> = {
  tipoComprobante: "tipo de comprobante",
  puntoVenta: "punto de venta",
  numeroComprobanteFiscal: "número",
  fecha: "fecha",
  proveedorId: "proveedor",
  importe: "total",
  desglose: "desglose",
};

type Estado =
  | { readonly tipo: "libre" }
  | { readonly tipo: "leyendo" }
  | { readonly tipo: "error"; readonly mensaje: string }
  | { readonly tipo: "listo"; readonly lectura: LecturaDeEgreso };

/**
 * Sube el original con un enlace de un solo uso (mismo sitio) y devuelve la
 * subida; `null` si no se pudo (la lectura sigue sirviendo igual).
 */
async function subirOriginal(
  archivo: File,
): Promise<{ readonly subidaId: string; readonly nombre: string } | null> {
  try {
    const pedida = await pedirSubidaDelLector(archivo.name, archivo.size);
    if (!pedida.ok) {
      return null;
    }
    const respuesta = await fetch(pedida.ruta, {
      method: "PUT",
      body: archivo,
      credentials: "omit",
    });
    return respuesta.ok
      ? { subidaId: pedida.subidaId, nombre: archivo.name }
      : null;
  } catch {
    return null;
  }
}

export function LectorDeComprobante({
  modo,
  egresoId,
  proveedor,
  adjuntar = true,
}: {
  readonly modo: "alta" | "detalle";
  readonly egresoId?: string;
  /** Si el archivo leído se adjunta al guardar (en el detalle, solo si el egreso no tiene comprobante). */
  readonly adjuntar?: boolean;
  /** En el alta: el formulario de proveedores para crear uno sin salir (lo que no está cargado). */
  readonly proveedor?: FormularioEnLinea;
}) {
  const raiz = useRef<HTMLDivElement>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const [estado, setEstado] = useState<Estado>({ tipo: "libre" });
  const [subidaFallida, setSubidaFallida] = useState(false);
  /** Cuál fue el último archivo elegido: la subida de uno anterior que termina tarde no lo pisa. */
  const turno = useRef(0);

  /** El formulario de egreso de esta ventana o sección: el que tiene el tipo de comprobante. */
  const formulario = (): HTMLFormElement | null => {
    const contexto =
      raiz.current?.closest("dialog") ?? raiz.current?.closest("section");
    return (
      contexto?.querySelector('[name="tipoComprobante"]')?.closest("form") ??
      null
    );
  };

  async function alElegir(archivo: File) {
    const destino = formulario();
    if (destino === null) {
      setEstado({
        tipo: "error",
        mensaje: "No encontré el formulario para completar.",
      });
      return;
    }
    setEstado({ tipo: "leyendo" });
    setSubidaFallida(false);
    // El archivo anterior (si había) deja de ser el leído; el nuevo sube en paralelo a la lectura.
    destino.dispatchEvent(
      new CustomEvent(EVENTO_DE_ADJUNTO_LEIDO, { detail: null }),
    );
    turno.current += 1;
    const esteTurno = turno.current;
    const subida = adjuntar
      ? subirOriginal(archivo).then((subido) => {
          if (esteTurno !== turno.current) {
            return;
          }
          if (subido === null) {
            setSubidaFallida(true);
          } else {
            destino.dispatchEvent(
              new CustomEvent(EVENTO_DE_ADJUNTO_LEIDO, { detail: subido }),
            );
          }
        })
      : Promise.resolve();
    try {
      const { imagenes, textoQr } = await prepararDocumento(archivo);
      const datos = new FormData();
      imagenes.forEach((imagen, posicion) => {
        datos.append("imagen", imagen, `pagina-${posicion + 1}.jpg`);
      });
      if (textoQr !== null) {
        datos.append("qr", textoQr);
      }
      if (egresoId !== undefined) {
        datos.append("egresoId", egresoId);
      }
      const lectura = await leerComprobante(datos);
      if (!lectura.ok) {
        setEstado({ tipo: "error", mensaje: lectura.mensaje });
        return;
      }
      for (const [nombre, valor] of Object.entries(lectura.campos)) {
        // El concepto lo escribió la persona, o no: nunca se pisa lo que ya hay.
        if (nombre === "concepto" && valorDe(destino, nombre) !== "") {
          continue;
        }
        ponerValor(destino, nombre, valor);
      }
      for (const nombre of lectura.dudosos) {
        marcarDudoso(destino, nombre);
      }
      if (lectura.desglose.length > 0) {
        destino.dispatchEvent(
          new CustomEvent(EVENTO_DE_FILAS, {
            detail: { prefijo: "linea", filas: lectura.desglose },
          }),
        );
      }
      setEstado({ tipo: "listo", lectura });
    } catch {
      setEstado({
        tipo: "error",
        mensaje:
          "No se pudo leer el archivo. Probá con una foto más clara o cargá los datos a mano.",
      });
    } finally {
      if (entrada.current !== null) {
        entrada.current.value = "";
      }
      await subida;
    }
  }

  return (
    <div
      ref={raiz}
      data-lector-de-comprobante
      className="mb-4 flex flex-col gap-2 rounded-control border border-borde bg-superficie-2 p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Boton
          variante="secundario"
          type="button"
          cargando={estado.tipo === "leyendo"}
          onClick={() => entrada.current?.click()}
        >
          <ScanText aria-hidden="true" />
          {estado.tipo === "leyendo" ? "Leyendo…" : "Leer desde foto o PDF"}
        </Boton>
        <span className="text-[13px] text-texto-3">
          {modo === "alta"
            ? "Completa el formulario con la factura o el ticket; vos revisás y guardás."
            : "Completa el tipo, el número y el desglose de IVA y percepciones; vos revisás y guardás."}
        </span>
      </div>
      <input
        ref={entrada}
        type="file"
        accept="image/*,application/pdf"
        aria-label="Archivo del comprobante a leer"
        className="sr-only"
        tabIndex={-1}
        onChange={(evento) => {
          const archivo = evento.target.files?.[0];
          if (archivo !== undefined) {
            void alElegir(archivo);
          }
        }}
      />
      {estado.tipo === "error" ? (
        <p role="alert" className="text-[13px] text-peligro">
          {estado.mensaje}
        </p>
      ) : null}
      {subidaFallida ? (
        <p role="alert" className="text-[13px] text-aviso">
          {modo === "alta"
            ? "No se pudo guardar el archivo; adjuntalo a mano en Comprobante."
            : "No se pudo guardar el archivo; adjuntalo a mano editando el egreso."}
        </p>
      ) : null}
      {estado.tipo === "listo" ? (
        <div role="status" className="flex flex-col gap-1 text-[13px]">
          <p>
            Listo: completé los campos
            {estado.lectura.conQr ? " (con el QR de ARCA)" : ""}. Revisá antes
            de guardar.
          </p>
          {estado.lectura.avisos.map((aviso) => (
            <p key={aviso} className="text-aviso">
              {aviso}
            </p>
          ))}
          {estado.lectura.notas.map((nota) => (
            <p key={nota} className="text-texto-3">
              {nota}
            </p>
          ))}
          {estado.lectura.paisSugerido === null ? null : (
            <p>País sugerido del prestador: {estado.lectura.paisSugerido}.</p>
          )}
          {estado.lectura.dudosos.length > 0 ? (
            <p className="text-aviso">
              Mirá con cuidado:{" "}
              {estado.lectura.dudosos
                .map((campo) => ETIQUETA_DE_CAMPO[campo] ?? campo)
                .join(", ")}
              .
            </p>
          ) : null}
          <p className="text-texto-3">
            Costo de la lectura: USD {estado.lectura.costoUsd}.
          </p>
        </div>
      ) : null}
      {modo === "alta" && proveedor !== undefined
        ? (() => {
            const leido =
              estado.tipo === "listo" &&
              estado.lectura.proveedor !== null &&
              estado.lectura.proveedor.id === null
                ? estado.lectura.proveedor
                : null;
            return (
              <AltaEnLinea
                key={leido?.cuit ?? "vacio"}
                titulo="Nuevo proveedor"
                boton={
                  leido === null
                    ? "Nuevo proveedor"
                    : `Crear proveedor «${leido.razonSocial ?? leido.cuit ?? ""}»`
                }
                destacado={leido !== null}
                formulario={proveedor}
                prellenado={
                  leido === null
                    ? undefined
                    : {
                        ...(leido.razonSocial === null
                          ? {}
                          : { razonSocial: leido.razonSocial }),
                        ...(leido.cuit === null ? {} : { cuit: leido.cuit }),
                        ...(leido.condicionIva === null
                          ? {}
                          : { condicionIva: leido.condicionIva }),
                      }
                }
                accion={crearProveedorEnLinea}
                alCrear={({ id, nombre }) => {
                  const destino = formulario();
                  const selector = destino?.querySelector<HTMLSelectElement>(
                    'select[name="proveedorId"]',
                  );
                  if (
                    destino === null ||
                    destino === undefined ||
                    selector === null ||
                    selector === undefined
                  ) {
                    return;
                  }
                  selector.append(new Option(nombre, id));
                  ponerValor(destino, "proveedorId", id);
                  selector.removeAttribute("aria-invalid");
                }}
              />
            );
          })()
        : null}
    </div>
  );
}
