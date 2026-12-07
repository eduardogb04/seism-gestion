import { ORIGENES, type Proyeccion } from "../../dominio/proyeccion/calculo.ts";
import { type Celda, crearXlsx } from "../formatos/xlsx.ts";

export function excelDeProyeccion(datos: Proyeccion): Buffer {
  const { moneda, desde, saldoHoy, semanas, sinFecha, sinImporte } = datos;
  return crearXlsx([
    {
      nombre: `Semanas ${moneda}`,
      columnas: [
        "Semana",
        "Desde",
        "Hasta",
        "Entradas",
        "Salidas",
        "Neto",
        "Saldo",
      ],
      filas: [
        ["Saldo de hoy", desde, null, null, null, null, { centavos: saldoHoy }],
        ...semanas.map((s, i) => [
          i + 1,
          s.desde,
          s.hasta,
          { centavos: s.entradas },
          { centavos: s.salidas },
          { centavos: s.neto },
          { centavos: s.saldo },
        ]),
      ],
      negritas: [0],
    },
    {
      nombre: `Detalle ${moneda}`,
      columnas: [
        "Semana",
        "Fecha",
        "Origen",
        "Concepto",
        "Contraparte",
        "Movimiento",
        "Importe",
        "Marca",
        "Enlace",
      ],
      filas: [
        ...semanas.flatMap((semana, i) =>
          semana.items.map((item): Celda[] => [
            i + 1,
            item.fecha,
            ORIGENES[item.origen],
            item.concepto,
            item.contraparte,
            item.sentido === "entrada" ? "Entrada" : "Salida",
            item.importe,
            item.marca,
            item.enlace,
          ]),
        ),
        ...sinFecha.map((h): Celda[] => [
          null,
          null,
          ORIGENES.hito,
          h.concepto,
          h.contraparte,
          "Entrada",
          null,
          "sin fecha",
          h.enlace,
        ]),
        ...sinImporte.map((o): Celda[] => [
          null,
          o.fecha,
          ORIGENES.obligacion,
          o.concepto,
          o.contraparte,
          "Salida",
          null,
          "sin importe",
          o.enlace,
        ]),
      ],
    },
  ]);
}
