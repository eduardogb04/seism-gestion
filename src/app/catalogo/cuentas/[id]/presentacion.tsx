import type { ReactNode } from "react";
import { montoDe } from "../../../_plata/importes-escritos.ts";
import { clasesDeBoton } from "../../../_ui/boton.tsx";
import { Enlace } from "../../../_ui/enlace-next.ts";

export function Cifra({
  centavos,
  moneda,
}: {
  readonly centavos: bigint | null;
  readonly moneda: string;
}) {
  return centavos === null ? (
    <span className="text-texto-3">Sin saldo conocido</span>
  ) : (
    <span className="cifras wrap-anywhere">
      {moneda} {montoDe(centavos)}
    </span>
  );
}

export function diaDePantalla(dia: string) {
  return dia.split("-").reverse().join("/");
}

export function Abrir({
  href,
  children,
  principal = false,
}: {
  readonly href: string;
  readonly children: ReactNode;
  readonly principal?: boolean;
}) {
  return (
    <Enlace
      href={href}
      scroll={false}
      className={clasesDeBoton(principal ? "primario" : "secundario")}
    >
      {children}
    </Enlace>
  );
}

export function Panel({
  titulo,
  children,
}: {
  readonly titulo: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
      <h2 className="m-0 text-base font-semibold">{titulo}</h2>
      {children}
    </section>
  );
}
