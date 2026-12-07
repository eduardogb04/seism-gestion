"use client";

import { useActionState, useRef } from "react";
import { Boton } from "../../../_ui/boton.tsx";
import {
  CampoArchivo,
  CampoTexto,
  CasillaSiNo,
} from "../../../_ui/campo-texto.tsx";
import { Selector } from "../../../_ui/selector.tsx";
import { Tabla } from "../../../_ui/tabla.tsx";
import type { EstadoImportacion } from "./tipos.ts";

const COLUMNAS = [
  ["fecha", "Fecha"],
  ["descripcion", "Descripción"],
  ["importe", "Importe con signo"],
  ["debito", "Débito"],
  ["credito", "Crédito"],
  ["saldo", "Saldo"],
  ["referencia", "Referencia"],
] as const;

export function ImportarExtracto({
  accion,
}: {
  readonly accion: (
    previo: EstadoImportacion,
    datos: FormData,
  ) => Promise<EstadoImportacion>;
}) {
  const archivo = useRef<File | null>(null);
  const [estado, enviar, enviando] = useActionState(
    async (previo: EstadoImportacion, datos: FormData) => {
      const elegido = datos.get("archivo");
      if (elegido instanceof File && elegido.size > 0) {
        archivo.current = elegido;
        datos.set("accion", "nuevo");
      }
      if (archivo.current !== null) datos.set("archivo", archivo.current);
      return accion(previo, datos);
    },
    { vista: null, completo: false, error: null, elegido: null, nombre: null },
  );
  const vista = estado.vista;
  const mapeo = estado.elegido ?? vista?.mapeo;

  return (
    <form action={enviar} className="flex flex-col gap-4">
      {estado.error === null ? null : (
        <p role="alert" className="text-peligro">
          {estado.error}
        </p>
      )}
      <CampoArchivo
        etiqueta={vista === null ? "Extracto CSV o XLSX" : "Cambiar archivo"}
        name="archivo"
        accept=".csv,.xlsx,.xls"
      />
      {estado.nombre === null ? null : (
        <p className="m-0 break-words text-sm text-texto-3">{estado.nombre}</p>
      )}
      <CasillaSiNo
        name="completo"
        value="on"
        etiqueta="Es el extracto completo del período, sin filtros"
        defaultChecked={estado.completo}
      />
      {vista === null || mapeo === undefined ? (
        <Boton
          variante="primario"
          type="submit"
          name="accion"
          value="nuevo"
          cargando={enviando}
        >
          Ver vista previa
        </Boton>
      ) : (
        <>
          <div key={JSON.stringify(mapeo)} className="grid grid-cols-2 gap-3">
            <CampoTexto
              etiqueta="Filas antes del encabezado"
              type="number"
              min={0}
              max={19999}
              name="saltar"
              defaultValue={String(mapeo.saltar)}
              required
            />
            <Selector
              etiqueta="Separador decimal"
              name="decimal"
              defaultValue={mapeo.decimal}
              opciones={[
                { valor: ",", texto: "Coma (1.234,56)" },
                { valor: ".", texto: "Punto (1,234.56)" },
              ]}
            />
            {COLUMNAS.map(([campo, etiqueta]) => (
              <Selector
                key={campo}
                etiqueta={etiqueta}
                name={campo}
                required={campo === "fecha" || campo === "descripcion"}
                defaultValue={mapeo[campo]?.toString() ?? ""}
                opciones={[
                  { valor: "", texto: "Sin columna" },
                  ...vista.columnas.map((nombre, i) => ({
                    valor: String(i),
                    texto: `${i + 1}. ${nombre || "Sin encabezado"}`,
                  })),
                ]}
              />
            ))}
          </div>
          <div className="[&_td]:min-w-0 [&_td]:px-2 [&_th]:px-2">
            <Tabla
              titulo="Vista previa del extracto"
              cabeceras={["Fila", "Valores"]}
            >
              {vista.filas.map((fila, i) => {
                const numero = vista.mapeo.saltar + i + 2;
                return (
                  <tr key={numero}>
                    <td className="cifras align-top">{numero}</td>
                    <td className="break-all">
                      {fila
                        .map((v, c) => (v ? `${c + 1}. ${v}` : ""))
                        .filter(Boolean)
                        .join(" · ")}
                    </td>
                  </tr>
                );
              })}
            </Tabla>
          </div>
          <div className="flex flex-wrap gap-2">
            <Boton
              variante="secundario"
              type="submit"
              name="accion"
              value="remapear"
              cargando={enviando}
            >
              Actualizar vista previa
            </Boton>
            <Boton
              variante="primario"
              type="submit"
              name="accion"
              value="importar"
              cargando={enviando}
            >
              Importar extracto
            </Boton>
          </div>
        </>
      )}
    </form>
  );
}
