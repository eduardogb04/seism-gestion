"use client";

import { useCallback, useState } from "react";
import type { CampoAbm } from "../../casos-uso/abm/definicion.ts";
import type { listarCheques } from "../../server/bancos/cheques.ts";
import { Boton } from "../_ui/boton.tsx";
import { Enlace } from "../_ui/enlace-next.ts";
import { FormularioAbm } from "../_ui/formulario-abm.tsx";
import { Tabla } from "../_ui/tabla.tsx";
import { Ventana } from "../_ui/ventana.tsx";
import {
  Cifra,
  diaDePantalla,
} from "../catalogo/cuentas/[id]/presentacion.tsx";
import { confirmarDeposito, confirmarRechazo } from "./acciones.ts";
import { NOMBRE_ESTADO } from "./estados.ts";

const CAMPOS_DEPOSITO = [
  [
    "cuentaBancoId",
    {
      tipo: "relacion",
      etiqueta: "Cuenta bancaria",
      entidad: "Cuenta",
      mostrar: "nombre",
      obligatoria: true,
    },
  ],
  ["fecha", { tipo: "fecha", etiqueta: "Fecha de depósito" }],
  [
    "fechaAcreditacion",
    { tipo: "fecha", etiqueta: "Fecha de acreditación", opcional: true },
  ],
] as const satisfies readonly (readonly [string, CampoAbm])[];
const CAMPOS_RECHAZO = [
  ["fecha", { tipo: "fecha", etiqueta: "Fecha de rechazo" }],
  ["motivo", { tipo: "texto", etiqueta: "Motivo" }],
] as const satisfies readonly (readonly [string, CampoAbm])[];

type Fila = Awaited<ReturnType<typeof listarCheques>>["cheques"][number];

export function TablaCheques({
  filas,
  puede,
  bancos,
  hoy,
}: {
  readonly filas: readonly Fila[];
  readonly puede: boolean;
  readonly bancos: readonly { id: string; nombre: string; moneda: string }[];
  readonly hoy: string;
}) {
  const [elegidos, cambiar] = useState<readonly string[]>([]);
  const [ventana, mostrar] = useState<
    { tipo: "deposito" } | { tipo: "rechazo"; fila: Fila } | null
  >(null);
  const cerrar = useCallback(() => mostrar(null), []);
  const borrarSeleccion = useCallback(() => {
    cerrar();
    cambiar([]);
  }, [cerrar]);
  const seleccion = filas.filter(
    (c) => c.estado === "en_cartera" && elegidos.includes(c.id),
  );
  const moneda = seleccion[0]?.moneda;
  return (
    <>
      {puede && filas.some((c) => c.estado === "en_cartera") ? (
        <div className="flex flex-wrap items-center gap-2">
          <Boton
            type="button"
            variante="primario"
            disabled={seleccion.length === 0}
            onClick={() => mostrar({ tipo: "deposito" })}
          >
            Depositar
          </Boton>
          {seleccion.length > 0 ? (
            <span className="text-sm text-texto-3">
              {seleccion.length} en la selección
            </span>
          ) : null}
        </div>
      ) : null}
      {filas.length === 0 ? (
        <p className="m-0 text-sm text-texto-3">
          No hay cheques para este filtro.
        </p>
      ) : (
        <div className="[&_td]:min-w-0 [&_td]:px-2 [&_th]:px-2 md:[&_td]:px-4 md:[&_th]:px-4">
          <Tabla
            titulo="Cheques"
            cabeceras={[
              "Cheque",
              "Banco y contraparte",
              "Fecha de pago",
              "Importe",
              "Estado",
              ...(puede ? ["Acciones"] : []),
            ]}
            ocultas={[1, 2, 4]}
            derecha={[3]}
          >
            {filas.map((c) => (
              <tr key={c.id}>
                <td className="wrap-anywhere">
                  <div className="flex items-start gap-2">
                    {puede && c.estado === "en_cartera" ? (
                      <input
                        aria-label={`Seleccionar cheque ${c.numero}`}
                        type="checkbox"
                        checked={elegidos.includes(c.id)}
                        disabled={moneda !== undefined && c.moneda !== moneda}
                        onChange={(evento) => {
                          const marcada = evento.currentTarget.checked;
                          cambiar((prev) =>
                            marcada
                              ? [...prev, c.id]
                              : prev.filter((id) => id !== c.id),
                          );
                        }}
                      />
                    ) : null}
                    <div className="min-w-0">
                      {c.enlace === null ? (
                        c.numero
                      ) : (
                        <Enlace href={c.enlace}>{c.numero}</Enlace>
                      )}
                      <span className="block text-xs text-texto-3">
                        {c.formato === "echeq" ? "ECHEQ" : "Físico"}
                      </span>
                      <div className="mt-1 grid gap-1 text-xs lg:hidden">
                        <Contraparte fila={c} />
                        <span>{diaDePantalla(c.fechaPago)}</span>
                        <Estado fila={c} />
                      </div>
                      {c.venceParaDepositar ? (
                        <p className="m-0 mt-1 text-xs text-aviso">
                          Vence el plazo para depositar
                        </p>
                      ) : null}
                    </div>
                  </div>
                </td>
                <td className="hidden wrap-anywhere lg:table-cell">
                  <Contraparte fila={c} />
                </td>
                <td className="hidden lg:table-cell">
                  {diaDePantalla(c.fechaPago)}
                </td>
                <td className="text-right">
                  <Cifra centavos={c.importeCentavos} moneda={c.moneda} />
                </td>
                <td className="hidden lg:table-cell">
                  <Estado fila={c} />
                </td>
                {puede ? (
                  <td>
                    {c.estado === "en_cartera" || c.estado === "depositado" ? (
                      <button
                        type="button"
                        className="cursor-pointer text-left text-sm text-peligro underline"
                        onClick={() => mostrar({ tipo: "rechazo", fila: c })}
                      >
                        Marcar rechazado
                      </button>
                    ) : null}
                  </td>
                ) : null}
              </tr>
            ))}
          </Tabla>
        </div>
      )}
      {ventana?.tipo === "deposito" ? (
        <Ventana
          titulo="Depositar cheques"
          rutaAlCerrar="/cheques"
          alCerrar={borrarSeleccion}
        >
          <p className="mt-0 text-sm">
            {seleccion.length === 1
              ? "1 cheque para depositar."
              : `${seleccion.length} cheques para depositar.`}
          </p>
          <FormularioAbm
            accion={confirmarDeposito.bind(
              null,
              seleccion.map(({ id }) => id),
            )}
            campos={CAMPOS_DEPOSITO}
            elegibles={{
              cuentaBancoId: bancos
                .filter((b) => b.moneda === moneda)
                .map((b) => ({ valor: b.id, texto: b.nombre })),
            }}
            inicial={{ escrito: { fecha: hoy }, errores: {} }}
            enviar={{ texto: "Depositar", variante: "primario" }}
            rutaAlCancelar="/cheques"
            alCancelar={cerrar}
          />
        </Ventana>
      ) : ventana?.tipo === "rechazo" ? (
        <Ventana
          titulo={`Marcar rechazado · ${ventana.fila.numero}`}
          rutaAlCerrar="/cheques"
          alCerrar={cerrar}
        >
          <FormularioAbm
            accion={confirmarRechazo.bind(null, ventana.fila.id)}
            campos={CAMPOS_RECHAZO}
            elegibles={{}}
            inicial={{ escrito: { fecha: hoy }, errores: {} }}
            enviar={{ texto: "Marcar rechazado", variante: "peligro" }}
            rutaAlCancelar="/cheques"
            alCancelar={cerrar}
          />
        </Ventana>
      ) : null}
    </>
  );
}

function Contraparte({ fila }: { readonly fila: Fila }) {
  return (
    <div className="text-texto-2">
      {[fila.banco, fila.contraparte, fila.cuitLibrador]
        .filter(Boolean)
        .join(" · ")}
    </div>
  );
}

function Estado({ fila }: { readonly fila: Fila }) {
  return (
    <span
      className={
        fila.estado === "rechazado" || fila.estado === "anulado"
          ? "w-fit rounded-full bg-peligro-suave px-2 py-0.5 text-xs font-medium text-peligro"
          : "w-fit rounded-full bg-superficie-2 px-2 py-0.5 text-xs font-medium text-texto"
      }
    >
      {NOMBRE_ESTADO[fila.estado]}
    </span>
  );
}
