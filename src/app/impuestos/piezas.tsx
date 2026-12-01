import type { ReactNode } from "react";
import { montoDe } from "../_plata/importes-escritos.ts";

export const SECCION =
  "flex flex-col gap-3 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta";

/** Pesos en una línea, a la derecha. */
export function Pesos({ centavos }: { readonly centavos: bigint | null }) {
  return (
    <span className="cifras whitespace-nowrap">
      {centavos === null ? "—" : `ARS ${montoDe(centavos)}`}
    </span>
  );
}

export const dmy = (dia: string) => dia.split("-").reverse().join("/");

/** Una línea «texto … importe» de un resumen. */
export function Linea({
  texto,
  children,
  fuerte = false,
}: {
  readonly texto: ReactNode;
  readonly children: ReactNode;
  readonly fuerte?: boolean;
}) {
  return (
    <div
      className={`flex flex-wrap justify-between gap-2 py-1.5 ${fuerte ? "border-t border-borde font-semibold" : ""}`}
    >
      <dt className={fuerte ? "" : "text-texto-2"}>{texto}</dt>
      <dd className="m-0">{children}</dd>
    </div>
  );
}

export function Aviso({ children }: { readonly children: ReactNode }) {
  return (
    <p className="m-0 rounded-control bg-peligro-suave px-3 py-2 text-sm text-peligro">
      {children}
    </p>
  );
}
