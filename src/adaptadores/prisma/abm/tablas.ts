/**
 * Qué tabla de Prisma es cada entidad con ABM (F1-03, ADR 0031): el único
 * pegamento por entidad del lado de la base. Un ABM nuevo suma su línea; si a
 * su modelo le faltan las columnas de auditable o sus datos no coinciden con
 * `EntidadesAbm`, no compila.
 */

import type {
  EntidadAbm,
  RepositorioAbm,
} from "../../../puertos/repositorios/abm.ts";
import type { Prisma } from "../generado/client.ts";
import { crearRepositorioCuentasPrisma } from "./cuentas.ts";
import { CONVERSION_EGRESO, importeDeColumnas } from "./egresos.ts";
import { CONVERSION_GASTO_RECURRENTE } from "./gastos-recurrentes.ts";
import { CONVERSION_PERSONAL } from "./personal.ts";
import {
  CONVERSION_PLANTILLA,
  tablaDePlantillas,
} from "./plantillas-de-hitos.ts";
import {
  CONVERSION_PLANTILLA_DE_RECURSOS,
  tablaDePlantillasDeRecursos,
} from "./plantillas-de-recursos.ts";
import {
  crearRepositorioAbmPrisma,
  crearRepositorioConConversion,
} from "./repositorio.ts";

const REPOSITORIOS: {
  readonly [E in EntidadAbm]: (
    cliente: Prisma.TransactionClient,
  ) => RepositorioAbm<E>;
} = {
  Grupo: (cliente) =>
    crearRepositorioAbmPrisma(cliente, "Grupo", cliente.grupo),
  Cliente: (cliente) =>
    crearRepositorioAbmPrisma(cliente, "Cliente", cliente.cliente),
  Proveedor: (cliente) =>
    crearRepositorioAbmPrisma(cliente, "Proveedor", cliente.proveedor),
  Sitio: (cliente) =>
    crearRepositorioAbmPrisma(cliente, "Sitio", cliente.sitio),
  Camion: (cliente) =>
    crearRepositorioAbmPrisma(cliente, "Camion", cliente.camion),
  TipoServicio: (cliente) =>
    crearRepositorioAbmPrisma(cliente, "TipoServicio", cliente.tipoServicio),
  CentroCosto: (cliente) =>
    crearRepositorioAbmPrisma(cliente, "CentroCosto", cliente.centroCosto),
  Cuenta: crearRepositorioCuentasPrisma,
  Egreso: (cliente) =>
    crearRepositorioConConversion(
      cliente,
      "Egreso",
      cliente.egreso,
      CONVERSION_EGRESO,
      async (where) =>
        (
          await cliente.egreso.groupBy({
            by: ["importeMoneda"],
            where,
            _sum: { importeCentavos: true },
          })
        ).map(({ importeMoneda, _sum }) =>
          importeDeColumnas(_sum.importeCentavos ?? 0n, importeMoneda),
        ),
    ),
  GastoRecurrente: (cliente) =>
    crearRepositorioConConversion(
      cliente,
      "GastoRecurrente",
      cliente.gastoRecurrente,
      CONVERSION_GASTO_RECURRENTE,
    ),
  Personal: (cliente) =>
    crearRepositorioConConversion(
      cliente,
      "Personal",
      cliente.personal,
      CONVERSION_PERSONAL,
    ),
  PlantillaHitos: (cliente) =>
    crearRepositorioConConversion(
      cliente,
      "PlantillaHitos",
      tablaDePlantillas(cliente.plantillaHitos),
      CONVERSION_PLANTILLA,
    ),
  PlantillaRecursos: (cliente) =>
    crearRepositorioConConversion(
      cliente,
      "PlantillaRecursos",
      tablaDePlantillasDeRecursos(cliente.plantillaRecursos),
      CONVERSION_PLANTILLA_DE_RECURSOS,
    ),
};

/** El repositorio de `entidad` en la transacción de `cliente`. */
export function repositorioAbmPrisma<E extends EntidadAbm>(
  cliente: Prisma.TransactionClient,
  entidad: E,
): RepositorioAbm<E> {
  return REPOSITORIOS[entidad](cliente);
}
