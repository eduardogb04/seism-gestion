"use client";

/**
 * Los filtros de *Por cobrar* y *Por pagar* (F1): quién (cliente o proveedor,
 * los que tienen algo pendiente) y el atajo «Solo vencidos». Conservan los
 * demás parámetros de la dirección y vuelven a la primera página.
 */

import { ChevronDown } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation.js";
import { cn } from "../_ui/cn.ts";
import { Enlace } from "../_ui/enlace-next.ts";

export function FiltrosDePendientes({
  nombre,
  todos,
  opciones,
  elegido,
  soloVencidos,
}: {
  /** El parámetro de la dirección: `cliente` o `proveedor`. */
  readonly nombre: "cliente" | "proveedor";
  /** «Todos los clientes». */
  readonly todos: string;
  readonly opciones: readonly {
    readonly valor: string;
    readonly texto: string;
  }[];
  readonly elegido: string;
  readonly soloVencidos: boolean;
}) {
  const ruta = usePathname();
  const router = useRouter();
  const actuales = useSearchParams();
  const con = (cambios: Readonly<Record<string, string | null>>): string => {
    const consulta = new URLSearchParams(actuales.toString());
    consulta.delete("pagina");
    for (const [clave, valor] of Object.entries(cambios)) {
      if (valor === null || valor === "") {
        consulta.delete(clave);
      } else {
        consulta.set(clave, valor);
      }
    }
    const texto = consulta.toString();
    return texto === "" ? ruta : `${ruta}?${texto}`;
  };
  return (
    <search className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0">
      <label className="relative inline-flex shrink-0 items-center">
        <span className="sr-only">{todos}</span>
        <select
          value={elegido}
          onChange={(e) =>
            router.push(con({ [nombre]: e.currentTarget.value }))
          }
          className={cn(
            "h-9 max-w-52 appearance-none truncate rounded-md border bg-superficie py-0 pr-8 pl-3 text-[13px] font-medium shadow-tarjeta transition-colors duration-150 hover:border-borde-fuerte pointer-coarse:h-10",
            elegido === ""
              ? "border-borde text-texto-2"
              : "border-acento/40 bg-acento-suave text-texto",
          )}
        >
          <option value="">{todos}</option>
          {opciones.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.texto}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-2.5 size-4 text-texto-3"
        />
      </label>
      <Enlace
        href={con({ vencidos: soloVencidos ? null : "1" })}
        aria-pressed={soloVencidos}
        className="presionable inline-flex h-9 shrink-0 items-center gap-1.5 pointer-coarse:h-10 rounded-md border border-borde bg-superficie px-3 text-[13px] font-medium text-texto-2 no-underline shadow-tarjeta hover:border-borde-fuerte hover:text-texto aria-pressed:border-acento/40 aria-pressed:bg-acento-suave aria-pressed:text-texto"
      >
        Solo vencidos
      </Enlace>
    </search>
  );
}
