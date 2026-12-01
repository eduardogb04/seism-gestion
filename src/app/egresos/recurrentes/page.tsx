import { GASTOS_RECURRENTES } from "../../../casos-uso/abm/gastos-recurrentes.ts";
import { sesionExigida } from "../../(auth)/sesion-actual.ts";
import {
  PaginaListado,
  type PropsListado,
} from "../../catalogo/_abm/paginas.tsx";

export default async function GastosRecurrentes(props: PropsListado) {
  const sesion = await sesionExigida();
  return (
    <PaginaListado
      bajada="Servicios, alquileres, seguros y abonos que se repiten. Cada período genera solo un egreso pendiente en Egresos; pausá uno destildando «Activo»."
      definicion={GASTOS_RECURRENTES}
      sesion={sesion}
      {...props}
    />
  );
}
