/** Del detalle y del resumen a las celdas del CSV (O7). Puro: sin base. */

import type { ConsultaValidada } from "./consulta-nucleo.ts";
import {
  armarCsv,
  type CeldaDeCsv,
  centavosEnDecimal,
} from "./consulta-nucleo.ts";
import type { FilaDeResumen } from "./resumen-nucleo.ts";

type Importe = { centavos: string; moneda: string };

const esImporte = (v: unknown): v is Importe =>
  typeof v === "object" && v !== null && "centavos" in v && "moneda" in v;

/** Cada campo de importe sale en dos columnas: el número y su moneda. */
export function csvDeConsulta(
  campos: ConsultaValidada["campos"],
  filas: readonly Readonly<Record<string, unknown>>[],
): Uint8Array {
  const encabezados = campos.flatMap((c) =>
    c.tipo === "importe" ? [c.nombre, `${c.nombre}_moneda`] : [c.nombre],
  );
  const cuerpo = filas.map((fila) =>
    campos.flatMap((c): CeldaDeCsv[] => {
      const v = fila[c.nombre];
      if (c.tipo === "importe") {
        return esImporte(v)
          ? [
              { numero: centavosEnDecimal(BigInt(v.centavos)) },
              { texto: v.moneda },
            ]
          : [null, null];
      }
      if (v === null || v === undefined) {
        return [null];
      }
      if (c.tipo === "numero") {
        return [{ numero: String(v) }];
      }
      if (c.tipo === "booleano") {
        return [{ texto: v === true ? "sí" : "no" }];
      }
      return [{ texto: String(v) }];
    }),
  );
  return armarCsv(encabezados, cuerpo);
}

export function csvDeResumen(
  dimensiones: readonly string[],
  filas: readonly FilaDeResumen[],
): Uint8Array {
  const llevaMoneda = filas.some((f) => esImporte(f.valor));
  const columnas = [
    ...dimensiones.filter((d) => d !== "moneda"),
    ...(llevaMoneda || dimensiones.includes("moneda") ? ["moneda"] : []),
  ];
  const cuerpo = filas.map((fila): CeldaDeCsv[] => [
    ...columnas.map((c): CeldaDeCsv => {
      if (c === "moneda" && esImporte(fila.valor)) {
        return { texto: fila.valor.moneda };
      }
      const v = fila[c];
      return v === undefined ? null : { texto: String(v) };
    }),
    esImporte(fila.valor)
      ? { numero: centavosEnDecimal(BigInt(fila.valor.centavos)) }
      : { numero: String(fila.valor) },
  ]);
  return armarCsv([...columnas, "valor"], cuerpo);
}
