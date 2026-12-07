/**
 * `RepositorioHitos` y `RepositorioRecursos` con Prisma (F3-02): la fila se lee
 * y se escribe con lo mismo que la de un ABM (`crearEscrituraPrisma`, con su
 * auditoría); los días pasan como en Egresos.
 */

import type { CobroDeHito } from "../../dominio/servicios/hitos-cobrables.ts";
import type {
  DatosHito,
  DatosRecurso,
  RepositorioHitos,
  RepositorioRecursos,
} from "../../puertos/repositorios/planificacion.ts";
import { crearEscrituraPrisma, desdeFila } from "./abm/repositorio.ts";
import { actorAJson, actorDesdeJson } from "./conversiones.ts";
import {
  type ServicioHito as FilaHito,
  type ServicioRecurso as FilaRecurso,
  Prisma,
} from "./generado/client.ts";
import { diaONada, fechaONada } from "./servicios.ts";

type Auditoria =
  | "id"
  | "creadoEn"
  | "creadoPor"
  | "actualizadoEn"
  | "actualizadoPor"
  | "eliminadoEn"
  | "eliminadoPor";

/** Las columnas de lo que se cobra → el cobro (el CHECK de la tabla garantiza que van coherentes). */
function cobroDeFila(
  fila: Pick<
    FilaHito,
    "cobrable" | "importeCentavos" | "importeMoneda" | "porcentaje"
  >,
): CobroDeHito | null {
  if (!fila.cobrable) {
    return null;
  }
  if (fila.porcentaje !== null) {
    return {
      tipo: "porcentaje",
      centesimas: Math.round(Number(fila.porcentaje) * 100),
    };
  }
  return fila.importeCentavos === null || fila.importeMoneda === null
    ? null
    : {
        tipo: "importe",
        centavos: fila.importeCentavos,
        moneda: fila.importeMoneda === "USD" ? "USD" : "ARS",
      };
}

function columnasDeCobro(cobro: CobroDeHito | null) {
  return {
    cobrable: cobro !== null,
    importeCentavos: cobro?.tipo === "importe" ? cobro.centavos : null,
    importeMoneda: cobro?.tipo === "importe" ? cobro.moneda : null,
    porcentaje:
      cobro?.tipo === "porcentaje"
        ? new Prisma.Decimal((cobro.centesimas / 100).toFixed(2))
        : null,
  };
}

const pasoDeHito = {
  aDatos({
    realizadoEn,
    realizadoPor,
    cobrable,
    importeCentavos,
    importeMoneda,
    porcentaje,
    ...resto
  }: Omit<FilaHito, Auditoria>): DatosHito {
    return {
      ...resto,
      cobro: cobroDeFila({
        cobrable,
        importeCentavos,
        importeMoneda,
        porcentaje,
      }),
      realizadoEn: diaONada(realizadoEn),
      realizadoPor: realizadoPor === null ? null : actorDesdeJson(realizadoPor),
    };
  },

  aFila({
    realizadoEn,
    realizadoPor,
    cobro,
    ...resto
  }: DatosHito): Omit<FilaHito, Auditoria> {
    return {
      ...resto,
      ...columnasDeCobro(cobro),
      realizadoEn: fechaONada(realizadoEn),
      realizadoPor: realizadoPor === null ? null : actorAJson(realizadoPor),
    };
  },
};

const pasoDeRecurso = {
  aDatos({
    desde,
    hasta,
    ...resto
  }: Omit<FilaRecurso, Auditoria>): DatosRecurso {
    return { ...resto, desde: diaONada(desde), hasta: diaONada(hasta) };
  },

  aFila({
    desde,
    hasta,
    ...resto
  }: DatosRecurso): Omit<FilaRecurso, Auditoria> {
    return { ...resto, desde: fechaONada(desde), hasta: fechaONada(hasta) };
  },
};

/** Un `RepositorioHitos` en la transacción de `cliente`. */
export function crearRepositorioHitosPrisma(
  cliente: Prisma.TransactionClient,
): RepositorioHitos {
  return {
    ...crearEscrituraPrisma<FilaHito, DatosHito>(
      cliente,
      "ServicioHito",
      {
        findUnique: (args) => cliente.servicioHito.findUnique(args),
        // Prisma pide `DbNull`, no `null`, para una columna `jsonb` vacía.
        create: ({ data }) =>
          cliente.servicioHito.create({
            data: { ...data, realizadoPor: data.realizadoPor ?? Prisma.DbNull },
          }),
        update: ({ where, data }) =>
          cliente.servicioHito.update({
            where,
            data: { ...data, realizadoPor: data.realizadoPor ?? Prisma.DbNull },
          }),
      },
      pasoDeHito,
    ),

    async listarDe(servicioId) {
      const filas = await cliente.servicioHito.findMany({
        where: { servicioId, eliminadoEn: null },
        orderBy: [{ orden: "asc" }, { creadoEn: "asc" }],
      });
      return filas.map((fila) => desdeFila(fila, pasoDeHito));
    },
  };
}

/** Un `RepositorioRecursos` en la transacción de `cliente`. */
export function crearRepositorioRecursosPrisma(
  cliente: Prisma.TransactionClient,
): RepositorioRecursos {
  return {
    ...crearEscrituraPrisma<FilaRecurso, DatosRecurso>(
      cliente,
      "ServicioRecurso",
      cliente.servicioRecurso,
      pasoDeRecurso,
    ),

    async listarDe(servicioId) {
      const filas = await cliente.servicioRecurso.findMany({
        where: { servicioId, eliminadoEn: null },
        orderBy: { creadoEn: "asc" },
      });
      return filas.map((fila) => desdeFila(fila, pasoDeRecurso));
    },
  };
}
