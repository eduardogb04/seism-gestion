/** Las piezas que comparten los paneles de etapa: subtítulos y grilla de métricas. */

import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { TarjetaKpi } from "./tarjeta-kpi.tsx";

/** Un subtítulo de panel, discreto, para separar sus partes. */
export function TituloDeParte({ children }: { readonly children: ReactNode }) {
  return (
    <h3 className="mt-6 mb-2 text-xs font-medium tracking-wide text-texto-2 uppercase">
      {children}
    </h3>
  );
}

export function GrillaDeMetricas({
  metricas,
}: {
  readonly metricas: readonly ComponentProps<typeof TarjetaKpi>[];
}) {
  return (
    <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
      {metricas.map((metrica) => (
        <TarjetaKpi key={metrica.titulo} {...metrica} />
      ))}
    </div>
  );
}

export type Accion = {
  readonly texto: string;
  readonly href: string;
  readonly Icono?: LucideIcon;
  /** La carga del servicio que escribe este botón (`estados.ts`): la marca `data-carga`. */
  readonly carga?: string;
};
