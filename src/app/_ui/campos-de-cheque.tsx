"use client";

import { useState } from "react";
import type { OpcionDeRelacion } from "../../casos-uso/abm/abm.ts";
import type { listarCheques } from "../../server/bancos/cheques.ts";
import { montoDe } from "../_plata/importes-escritos.ts";
import {
  Cifra,
  diaDePantalla,
} from "../catalogo/cuentas/[id]/presentacion.tsx";
import { CampoTexto, CasillaSiNo } from "./campo-texto.tsx";
import {
  useErroresDelFormulario,
  useEscritoEnVivo,
} from "./formulario-abm.tsx";
import { Selector } from "./selector.tsx";

type Cheque = Awaited<ReturnType<typeof listarCheques>>["cheques"][number];

export function CamposDeCheque({
  cuentas,
  recibido = false,
  cheques = [],
}: {
  readonly cuentas: readonly OpcionDeRelacion[];
  readonly recibido?: boolean;
  readonly cheques?: readonly Cheque[];
}) {
  const escrito = useEscritoEnVivo();
  const cuenta = cuentas.find((c) => c.valor === escrito.cuentaId);
  if (recibido)
    return cuenta?.tipoCuenta === "cartera" ? <DatosCheque recibido /> : null;
  if (cuenta?.tipoCuenta === "cartera") {
    return (
      <Endoso
        key={cuenta.valor}
        cheques={cheques.filter((c) => c.cuentaId === cuenta.valor)}
      />
    );
  }
  return cuenta?.tipoCuenta === "banco" ? <Emision key={cuenta.valor} /> : null;
}

function Emision() {
  const escrito = useEscritoEnVivo();
  const [conCheque, elegir] = useState(Boolean(escrito.chequeFormato));
  return (
    <div className="mt-3 grid gap-3">
      <CasillaSiNo
        etiqueta="Con cheque / ECHEQ"
        checked={conCheque}
        onChange={() => elegir(!conCheque)}
      />
      {conCheque ? <DatosCheque recibido={false} /> : null}
    </div>
  );
}

function DatosCheque({ recibido }: { readonly recibido: boolean }) {
  const escrito = useEscritoEnVivo();
  const errores = useErroresDelFormulario();
  const campos = (name: string) => ({
    name,
    defaultValue: escrito[name] ?? "",
    error: errores[name],
  });
  return (
    <fieldset className="mt-3 grid min-w-0 gap-3 rounded-control border border-borde p-3 sm:grid-cols-2">
      <legend className="px-1 text-sm font-medium">Cheque</legend>
      <Selector
        etiqueta="Formato"
        required
        opciones={[
          { valor: "", texto: "Elegí un formato" },
          { valor: "fisico", texto: "Físico" },
          { valor: "echeq", texto: "ECHEQ" },
        ]}
        {...campos("chequeFormato")}
      />
      <CampoTexto
        etiqueta="Número"
        type="text"
        maxLength={40}
        required
        {...campos("chequeNumero")}
      />
      {recibido ? (
        <>
          <CampoTexto
            etiqueta="Banco"
            type="text"
            maxLength={80}
            required
            {...campos("chequeBanco")}
          />
          <CampoTexto
            etiqueta="CUIT del librador"
            type="text"
            inputMode="numeric"
            maxLength={13}
            opcional
            {...campos("chequeCuitLibrador")}
          />
          <CampoTexto
            etiqueta="Fecha de emisión"
            type="date"
            opcional
            {...campos("chequeFechaEmision")}
          />
        </>
      ) : null}
      <CampoTexto
        etiqueta="Fecha de pago"
        type="date"
        required
        {...campos("chequeFechaPago")}
      />
    </fieldset>
  );
}

function Endoso({ cheques }: { readonly cheques: readonly Cheque[] }) {
  const escrito = useEscritoEnVivo();
  const errores = useErroresDelFormulario();
  const cheque = cheques.find((c) => c.id === escrito.chequeId);
  const importe = cheque === undefined ? "" : montoDe(cheque.importeCentavos);
  return (
    <div className="mt-3 grid gap-2">
      <Selector
        etiqueta="Cheque en cartera"
        name="chequeId"
        required
        defaultValue={cheque?.id ?? ""}
        error={errores.chequeId}
        opciones={[
          {
            valor: "",
            texto:
              cheques.length === 0
                ? "Sin cheques disponibles en esta moneda"
                : "Elegí un cheque",
          },
          ...cheques.map((c) => ({
            valor: c.id,
            texto: `${c.numero} · ${c.banco ?? ""} · ${diaDePantalla(c.fechaPago)} · ${c.moneda} ${montoDe(c.importeCentavos)}`,
          })),
        ]}
      />
      <input type="hidden" name="importe" value={importe} />
      {cheque === undefined ? null : (
        <p className="m-0 text-sm">
          Importe del pago{" "}
          <strong>
            <Cifra centavos={cheque.importeCentavos} moneda={cheque.moneda} />
          </strong>
        </p>
      )}
      {errores.importe === undefined ? null : (
        <p role="alert" className="m-0 text-sm text-peligro">
          {errores.importe}
        </p>
      )}
    </div>
  );
}
