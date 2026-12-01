/**
 * Cómo pasa un gasto recurrente entre su fila y el dominio (R12): `desde` y
 * `hasta` son `Date` en la base y `aaaa-mm-dd` en los datos, y el importe son
 * dos columnas. Las traducciones son las de los egresos.
 */

import type { DatosAbm } from "../../../puertos/repositorios/abm.ts";
import type { GastoRecurrente as FilaGasto } from "../generado/client.ts";
import { aDia, deDia, importeDeColumnas } from "./egresos.ts";
import { type Conversion, enColumna } from "./repositorio.ts";

export const CONVERSION_GASTO_RECURRENTE: Conversion<
  FilaGasto,
  DatosAbm<"GastoRecurrente">
> = {
  aDatos({ desde, hasta, importeCentavos, importeMoneda, ...resto }) {
    return {
      ...resto,
      desde: aDia(desde),
      hasta: hasta === null ? null : aDia(hasta),
      importe: importeDeColumnas(importeCentavos, importeMoneda),
    };
  },

  aFila({ desde, hasta, importe, ...resto }) {
    return {
      ...resto,
      desde: deDia(desde),
      hasta: hasta === null ? null : deDia(hasta),
      importeCentavos: importe.centavos,
      importeMoneda: importe.moneda,
    };
  },

  texto: (columna) =>
    columna === "desde" || columna === "hasta" ? undefined : columna,

  marcada: (columna) => columna,

  dia: (columna) =>
    columna === "desde" || columna === "hasta" ? columna : undefined,

  ordenPor: (columna, sentido) =>
    columna === "importe"
      ? { importeCentavos: sentido }
      : enColumna(columna, sentido),
};
