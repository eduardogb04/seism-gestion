/** Cómo pasa una persona del padrón entre su fila y el dominio (R13): `fechaIngreso` es `Date` en la base y `aaaa-mm-dd` en los datos. */

import type { DatosAbm } from "../../../puertos/repositorios/abm.ts";
import type { Personal as FilaPersonal } from "../generado/client.ts";
import { aDia, deDia } from "./egresos.ts";
import { type Conversion, enColumna } from "./repositorio.ts";

export const CONVERSION_PERSONAL: Conversion<
  FilaPersonal,
  DatosAbm<"Personal">
> = {
  aDatos: ({ fechaIngreso, ...resto }) => ({
    ...resto,
    fechaIngreso: fechaIngreso === null ? null : aDia(fechaIngreso),
  }),
  aFila: ({ fechaIngreso, ...resto }) => ({
    ...resto,
    fechaIngreso: fechaIngreso === null ? null : deDia(fechaIngreso),
  }),
  texto: (columna) => (columna === "fechaIngreso" ? undefined : columna),
  marcada: (columna) => columna,
  dia: (columna) => (columna === "fechaIngreso" ? columna : undefined),
  ordenPor: (columna, sentido) => enColumna(columna, sentido),
};
