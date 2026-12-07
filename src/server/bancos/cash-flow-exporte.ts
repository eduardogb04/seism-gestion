import { type Celda, crearXlsx, type Hoja } from "../formatos/xlsx.ts";
import type { leerCashFlow } from "./cash-flow.ts";

type Bloque = Awaited<ReturnType<typeof leerCashFlow>>[number];
type Fila = Bloque["total"];

const importe = (centavos: bigint | null): Celda =>
  centavos === null ? "Sin saldo conocido" : { centavos };

const porCuenta = (nombre: string, fila: Fila): Celda[] => [
  nombre,
  importe(fila.inicial),
  importe(fila.entradas),
  importe(fila.salidas),
  importe(fila.final),
];

function hojaDeCashFlow(bloque: Bloque): Hoja {
  const { moneda, filas, total, clientes, centros, movimientos } = bloque;
  const filasDeHoja: Celda[][] = filas.map((fila) =>
    porCuenta(fila.nombre, fila),
  );
  const negritas: number[] = [];
  if (filas.length > 0) {
    negritas.push(filasDeHoja.length);
    filasDeHoja.push(porCuenta(`Total ${moneda}`, total));
  } else {
    filasDeHoja.push(["No hay cuentas en esta moneda."]);
  }

  function agregarTabla(titulo: string, columnas: string[], filas: Celda[][]) {
    negritas.push(filasDeHoja.length + 1, filasDeHoja.length + 2);
    filasDeHoja.push([], [titulo], columnas, ...filas);
  }

  agregarTabla(
    "Entradas por cliente",
    ["Cliente", "Importe"],
    clientes.map(({ categoria, entradas }) => [categoria, importe(entradas)]),
  );
  agregarTabla(
    "Salidas por centro de costo",
    ["Centro de costo", "Importe"],
    centros.map(({ categoria, salidas }) => [categoria, importe(salidas)]),
  );
  agregarTabla(
    "Movimientos de cuenta",
    ["Clase", "Entradas", "Salidas"],
    movimientos.map(({ categoria, entradas, salidas }) => [
      categoria,
      importe(entradas),
      importe(salidas),
    ]),
  );

  return {
    nombre: moneda,
    columnas: ["Cuenta", "Saldo inicial", "Entradas", "Salidas", "Saldo final"],
    filas: filasDeHoja,
    negritas,
  };
}

export const excelDeCashFlow = (bloques: readonly Bloque[]): Buffer =>
  crearXlsx(bloques.map(hojaDeCashFlow));
