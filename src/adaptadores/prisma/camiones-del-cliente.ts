/**
 * `RepositorioServiciosCamiones` y `RepositorioInspecciones` con Prisma (R11):
 * la fila se lee y se escribe con lo mismo que la de un ABM
 * (`crearEscrituraPrisma`, con su auditoría); los días pasan como en Egresos.
 */

import type {
  DatosInspeccion,
  DatosServicioCamion,
  RepositorioInspecciones,
  RepositorioServiciosCamiones,
} from "../../puertos/repositorios/camiones-del-cliente.ts";
import { aDia, deDia } from "./abm/egresos.ts";
import { crearEscrituraPrisma, desdeFila } from "./abm/repositorio.ts";
import type {
  CamionInspeccion as FilaInspeccion,
  ServicioCamion as FilaServicioCamion,
  Prisma,
} from "./generado/client.ts";

type Auditoria =
  | "id"
  | "creadoEn"
  | "creadoPor"
  | "actualizadoEn"
  | "actualizadoPor"
  | "eliminadoEn"
  | "eliminadoPor";

const pasoDeServicioCamion = {
  aDatos(fila: Omit<FilaServicioCamion, Auditoria>): DatosServicioCamion {
    return fila;
  },
  aFila(datos: DatosServicioCamion): Omit<FilaServicioCamion, Auditoria> {
    return { ...datos, inspecciones: [...datos.inspecciones] };
  },
};

const pasoDeInspeccion = {
  aDatos({
    fecha,
    ...resto
  }: Omit<FilaInspeccion, Auditoria>): DatosInspeccion {
    return { ...resto, fecha: aDia(fecha) };
  },
  aFila({ fecha, ...resto }: DatosInspeccion): Omit<FilaInspeccion, Auditoria> {
    return { ...resto, fecha: deDia(fecha) };
  },
};

/** Un `RepositorioServiciosCamiones` en la transacción de `cliente`. */
export function crearRepositorioServiciosCamionesPrisma(
  cliente: Prisma.TransactionClient,
): RepositorioServiciosCamiones {
  return {
    ...crearEscrituraPrisma<FilaServicioCamion, DatosServicioCamion>(
      cliente,
      "ServicioCamion",
      cliente.servicioCamion,
      pasoDeServicioCamion,
    ),

    async listarDe(servicioId) {
      const filas = await cliente.servicioCamion.findMany({
        where: { servicioId, eliminadoEn: null },
        orderBy: { creadoEn: "asc" },
      });
      return filas.map((fila) => desdeFila(fila, pasoDeServicioCamion));
    },

    async ultimoServicioDe(camionId) {
      const fila = await cliente.servicioCamion.findFirst({
        where: { camionId, eliminadoEn: null },
        orderBy: { creadoEn: "desc" },
        select: { servicioId: true },
      });
      return fila?.servicioId ?? null;
    },
  };
}

/** Un `RepositorioInspecciones` en la transacción de `cliente`. */
export function crearRepositorioInspeccionesPrisma(
  cliente: Prisma.TransactionClient,
): RepositorioInspecciones {
  return {
    ...crearEscrituraPrisma<FilaInspeccion, DatosInspeccion>(
      cliente,
      "CamionInspeccion",
      cliente.camionInspeccion,
      pasoDeInspeccion,
    ),

    async listarDe(camionId) {
      const filas = await cliente.camionInspeccion.findMany({
        where: { camionId, eliminadoEn: null },
        orderBy: [{ fecha: "desc" }, { creadoEn: "desc" }],
      });
      return filas.map((fila) => desdeFila(fila, pasoDeInspeccion));
    },

    async ultimasPorCamionYTipo() {
      const filas = await cliente.camionInspeccion.findMany({
        where: { eliminadoEn: null, camion: { eliminadoEn: null } },
        orderBy: { fecha: "desc" },
        select: {
          camionId: true,
          tipo: true,
          fecha: true,
          camion: {
            select: {
              patenteTractor: true,
              cliente: { select: { razonSocial: true } },
            },
          },
        },
      });
      const vistas = new Set<string>();
      return filas.flatMap(({ camion, fecha, camionId, tipo }) => {
        const clave = `${camionId}/${tipo}`;
        if (vistas.has(clave)) {
          return [];
        }
        vistas.add(clave);
        return [
          {
            camionId,
            patente: camion.patenteTractor,
            clienteNombre: camion.cliente.razonSocial,
            tipo,
            fecha: aDia(fecha),
          },
        ];
      });
    },
  };
}
