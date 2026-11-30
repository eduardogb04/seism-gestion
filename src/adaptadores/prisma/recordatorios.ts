/**
 * `RepositorioRecordatorios` con Prisma (R15): la fila se lee y se escribe con
 * lo mismo que la de un ABM (`crearEscrituraPrisma`, con su auditoría); los
 * días pasan como en Egresos y el «hecho en» como fecha civil argentina.
 */

import { formatearISO, parsearISO } from "../../dominio/compartido/reloj.ts";
import type {
  DatosRecordatorio,
  RecordatorioConVinculos,
  RepositorioRecordatorios,
} from "../../puertos/repositorios/recordatorios.ts";
import { aDia, deDia } from "./abm/egresos.ts";
import { crearEscrituraPrisma, desdeFila } from "./abm/repositorio.ts";
import { aFechaHora, aInstante } from "./conversiones.ts";
import type {
  Recordatorio as FilaRecordatorio,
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

const paso = {
  aDatos({
    fecha,
    repetirHasta,
    hechoEn,
    ...resto
  }: Omit<FilaRecordatorio, Auditoria>): DatosRecordatorio {
    return {
      ...resto,
      fecha: aDia(fecha),
      repetirHasta: repetirHasta === null ? null : aDia(repetirHasta),
      hechoEn: hechoEn === null ? null : formatearISO(aFechaHora(hechoEn)),
    };
  },

  aFila({
    fecha,
    repetirHasta,
    hechoEn,
    ...resto
  }: DatosRecordatorio): Omit<FilaRecordatorio, Auditoria> {
    const hecho = hechoEn === null ? null : parsearISO(hechoEn);
    return {
      ...resto,
      fecha: deDia(fecha),
      repetirHasta: repetirHasta === null ? null : deDia(repetirHasta),
      hechoEn: hecho?.ok === true ? aInstante(hecho.fechaHora) : null,
    };
  },
};

const CON_VINCULOS = {
  servicio: { select: { id: true, codigo: true } },
  cliente: { select: { id: true, razonSocial: true } },
} as const;

type ConFila = FilaRecordatorio & {
  servicio: { id: string; codigo: string } | null;
  cliente: { id: string; razonSocial: string } | null;
};

function conVinculos(fila: ConFila): RecordatorioConVinculos {
  const { servicio, cliente, ...propia } = fila;
  return {
    registro: desdeFila(propia, paso),
    servicio,
    cliente:
      cliente === null ? null : { id: cliente.id, nombre: cliente.razonSocial },
  };
}

/** Un `RepositorioRecordatorios` en la transacción de `cliente`. */
export function crearRepositorioRecordatoriosPrisma(
  cliente: Prisma.TransactionClient,
): RepositorioRecordatorios {
  return {
    ...crearEscrituraPrisma<FilaRecordatorio, DatosRecordatorio>(
      cliente,
      "Recordatorio",
      cliente.recordatorio,
      paso,
    ),

    async posiblesEntre({ desde, hasta }) {
      const filas = await cliente.recordatorio.findMany({
        where: {
          eliminadoEn: null,
          fecha: { lt: deDia(hasta) },
          OR: [
            {
              repeticion: "no",
              fecha: { gte: deDia(desde), lt: deDia(hasta) },
            },
            {
              repeticion: { not: "no" },
              OR: [
                { repetirHasta: null },
                { repetirHasta: { gte: deDia(desde) } },
              ],
            },
          ],
        },
        orderBy: [{ fecha: "asc" }, { creadoEn: "asc" }],
        include: CON_VINCULOS,
      });
      return filas.map(conVinculos);
    },

    async conVinculos(id) {
      const fila = await cliente.recordatorio.findFirst({
        where: { id, eliminadoEn: null },
        include: CON_VINCULOS,
      });
      return fila === null ? null : conVinculos(fila);
    },
  };
}
