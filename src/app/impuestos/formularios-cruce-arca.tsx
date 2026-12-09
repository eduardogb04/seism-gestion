"use client";

import { useActionState, useId, useState } from "react";
import { Boton, clasesDeBoton } from "../_ui/boton.tsx";
import { CampoArchivo } from "../_ui/campo-texto.tsx";
import { Enlace } from "../_ui/enlace-next.ts";
import { Selector } from "../_ui/selector.tsx";
import { Tabla } from "../_ui/tabla.tsx";
import {
  cargarLoteArca,
  decidirLineaArca,
  subirExcelArca,
} from "./acciones.ts";
import { Aviso, dmy, Pesos } from "./piezas.tsx";

export function SubirExcelArca({ mes }: { readonly mes: string }) {
  const [error, subir, pendiente] = useActionState(
    subirExcelArca.bind(null, mes),
    null,
  );
  return (
    <form action={subir} className="flex flex-wrap items-end gap-3">
      <CampoArchivo
        name="archivo"
        etiqueta="Excel de ARCA"
        accept=".xlsx"
        required
      />
      <Boton variante="primario" type="submit" cargando={pendiente}>
        Subir Excel de Mis Comprobantes
      </Boton>
      {error && (
        <div className="w-full" role="alert">
          <Aviso>{error}</Aviso>
        </div>
      )}
    </form>
  );
}

export function DecisionArca({
  mes,
  lineaId,
  egresoId = null,
}: {
  readonly mes: string;
  readonly lineaId: string;
  readonly egresoId?: string | null;
}) {
  const [error, decidir, pendiente] = useActionState(
    decidirLineaArca.bind(null, mes, lineaId, egresoId),
    null,
  );
  return (
    <form action={decidir}>
      <Boton
        variante={egresoId ? "secundario" : "fantasma"}
        type="submit"
        cargando={pendiente}
      >
        {egresoId ? "Es este" : "No corresponde"}
      </Boton>
      {error && (
        <div role="alert">
          <Aviso>{error}</Aviso>
        </div>
      )}
    </form>
  );
}

export type CompraParaCargar = {
  id: string;
  comprobante: string;
  fecha: string;
  proveedor: string;
  proveedorNuevo: boolean;
  total: bigint;
  neto: bigint;
  iva: bigint;
  alicuota: string | null;
  otros: bigint;
  motivo: string | null;
};

export function FormularioLoteArca({
  mes,
  cruceId,
  filas,
  cuentas,
}: {
  readonly mes: string;
  readonly cruceId: string;
  readonly filas: readonly CompraParaCargar[];
  readonly cuentas: readonly { id: string; nombre: string }[];
}) {
  const idFormulario = useId();
  const [error, cargar, pendiente] = useActionState(
    cargarLoteArca.bind(null, mes, cruceId),
    null,
  );
  const [marcadas, marcar] = useState(
    () => new Set(filas.filter(({ motivo }) => !motivo).map(({ id }) => id)),
  );
  const total = filas.reduce(
    (suma, fila) => (marcadas.has(fila.id) ? suma + fila.total : suma),
    0n,
  );
  return (
    <>
      <Tabla
        titulo="Solo en ARCA"
        cabeceras={[
          "Selección",
          "Fecha",
          "Comprobante",
          "Proveedor",
          "Neto",
          "IVA",
          "Total",
          "Acciones",
        ]}
        derecha={[4, 5, 6]}
        ocultas={[4, 5]}
      >
        {filas.map((fila) => (
          <tr key={fila.id}>
            <td>
              {!fila.motivo && (
                <input
                  type="checkbox"
                  name="lineas"
                  value={fila.id}
                  form={idFormulario}
                  aria-label={`Seleccionar ${fila.comprobante} de ${fila.proveedor}`}
                  checked={marcadas.has(fila.id)}
                  disabled={pendiente}
                  onChange={(evento) => {
                    const seleccionadas = new Set(marcadas);
                    if (evento.currentTarget.checked)
                      seleccionadas.add(fila.id);
                    else seleccionadas.delete(fila.id);
                    marcar(seleccionadas);
                  }}
                />
              )}
            </td>
            <td>{dmy(fila.fecha)}</td>
            <td>{fila.comprobante}</td>
            <td>
              {fila.proveedor}
              {fila.proveedorNuevo && (
                <span className="block text-xs text-aviso">
                  Proveedor nuevo
                </span>
              )}
            </td>
            <td className="hidden text-right lg:table-cell">
              <Pesos centavos={fila.neto} />
            </td>
            <td className="hidden text-right lg:table-cell">
              <Pesos centavos={fila.iva} />
              {fila.alicuota && (
                <span className="block text-xs text-texto-2">
                  {fila.alicuota}
                </span>
              )}
            </td>
            <td className="text-right">
              <Pesos centavos={fila.total} />
              {fila.otros > 0n && (
                <span className="block text-xs text-texto-2">
                  + otros <Pesos centavos={fila.otros} />
                </span>
              )}
            </td>
            <td>
              {fila.motivo && (
                <div className="flex min-w-48 flex-col items-start gap-1">
                  <span className="text-xs text-aviso">{fila.motivo}</span>
                  <Enlace
                    href="/egresos?nuevo=1"
                    className={clasesDeBoton("secundario")}
                  >
                    Cargar a mano
                  </Enlace>
                </div>
              )}
              <DecisionArca mes={mes} lineaId={fila.id} />
            </td>
          </tr>
        ))}
      </Tabla>
      {filas.some(({ motivo }) => !motivo) && (
        <form
          id={idFormulario}
          action={cargar}
          className="flex flex-wrap items-end gap-3"
        >
          <Selector
            etiqueta="Cuenta de pago"
            name="cuentaId"
            defaultValue=""
            required
            opciones={[
              { valor: "", texto: "Elegí una cuenta" },
              ...cuentas.map(({ id, nombre }) => ({
                valor: id,
                texto: nombre,
              })),
            ]}
          />
          <div className="text-sm">
            <div>Fecha de pago = fecha del comprobante</div>
            <div aria-live="polite">
              Total seleccionado <Pesos centavos={total} />
            </div>
          </div>
          <Boton
            variante="primario"
            type="submit"
            cargando={pendiente}
            disabled={
              marcadas.size < 1 || marcadas.size > 500 || !cuentas.length
            }
          >
            Cargar {marcadas.size} {marcadas.size === 1 ? "egreso" : "egresos"}
          </Boton>
          {marcadas.size > 500 && (
            <p className="m-0 text-sm text-aviso">
              Seleccioná hasta 500 comprobantes por lote.
            </p>
          )}
          {!cuentas.length && (
            <p className="m-0 text-sm text-aviso">
              Hace falta una cuenta activa en pesos.
            </p>
          )}
          {error && (
            <div className="w-full" role="alert">
              <Aviso>{error}</Aviso>
            </div>
          )}
        </form>
      )}
    </>
  );
}
