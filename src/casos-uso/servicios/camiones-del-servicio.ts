/**
 * Los camiones del cliente sobre los que se trabaja en un servicio (R11) y qué
 * inspecciones se les hacen. Se cargan, se cambian las inspecciones y se
 * quitan en «Cotizado», «Adjudicado» y «En ejecución»; después solo se ven.
 *
 * - Toda escritura recibe el `Actor` primero, exige un rol que escriba
 *   (`AUT-0009`) y corre entera en una transacción, con la fila del servicio
 *   tomada.
 * - Lo que la persona corrige vuelve por campo, no se lanza.
 */

import {
  esTipoDeInspeccion,
  TIPOS_DE_INSPECCION,
  type TipoDeInspeccion,
} from "../../dominio/camiones/relojes.ts";
import type { Actor } from "../../dominio/compartido/actor.ts";
import {
  crearAuditable,
  marcarActualizado,
  marcarEliminado,
} from "../../dominio/compartido/auditable.ts";
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import { identificadorDesde } from "../../dominio/compartido/identificador.ts";
import type { Reloj } from "../../dominio/compartido/reloj.ts";
import { admiteCarga, cicloServicio } from "../../dominio/servicios/estados.ts";
import type { GeneradorId } from "../../puertos/generador-id.ts";
import type { Transaccional } from "../../puertos/repositorios/transaccion.ts";
import { type ErroresPorCampo, TODAS } from "../abm/abm.ts";
import { historialDe } from "./ciclo.ts";
import { prepararEscritura, vigentePorId } from "./planificacion.ts";
import { servicioVigente } from "./servicios.ts";

type Dependencias = {
  readonly transaccional: Transaccional;
  readonly reloj: Reloj;
  readonly generadorId: GeneradorId;
};

type Resultado =
  | { readonly ok: true }
  | { readonly ok: false; readonly errores: ErroresPorCampo };

export type DetalleDeCamiones = {
  readonly clienteId: string;
  readonly camiones: readonly {
    readonly id: string;
    readonly camionId: string;
    readonly patente: string;
    /** Vacía si no tiene cisterna. */
    readonly cisterna: string;
    readonly inspecciones: readonly TipoDeInspeccion[];
  }[];
  /** Los camiones del cliente que todavía no están en el servicio. */
  readonly disponibles: readonly {
    readonly valor: string;
    readonly texto: string;
  }[];
  /** ¿La etapa actual admite cargar y cambiar? */
  readonly editable: boolean;
};

export type CasosUsoCamionesDelServicio = {
  ver(servicioId: string): Promise<DetalleDeCamiones>;
  /** Suma un camión del cliente del servicio, con las cuatro inspecciones. */
  agregar(
    actor: Actor,
    servicioId: string,
    camionId: string,
  ): Promise<Resultado>;
  /** Deja tildadas exactamente esas inspecciones. */
  cambiarInspecciones(
    actor: Actor,
    id: string,
    inspecciones: readonly string[],
  ): Promise<void>;
  quitar(actor: Actor, id: string): Promise<void>;
};

export function crearCasosUsoCamionesDelServicio({
  transaccional,
  reloj,
  generadorId,
}: Dependencias): CasosUsoCamionesDelServicio {
  return {
    ver(servicioId) {
      return transaccional.ejecutar(async (repos) => {
        const { valor: servicio } = await servicioVigente(repos, servicioId);
        const estado = cicloServicio.estadoActual(
          await historialDe(repos, servicioId),
        );
        const cargados = await repos.serviciosCamiones.listarDe(servicioId);
        const delCliente = (
          await repos.abm("Camion").listar({
            buscaEn: [],
            filtros: [{ columna: "clienteId", igual: servicio.clienteId }],
            marcadas: [],
            periodo: null,
            orden: "patenteTractor",
            direccion: "asc",
            saltear: 0,
            cantidad: TODAS,
          })
        ).registros.map(({ valor }) => valor);
        const porId = new Map<string, (typeof delCliente)[number]>(
          delCliente.map((c) => [c.id, c]),
        );
        const sinListar = cargados
          .map(({ valor }) => valor.camionId)
          .filter((id) => !porId.has(id));
        for (const { valor } of await repos
          .abm("Camion")
          .buscarPorIds(sinListar)) {
          porId.set(valor.id, valor);
        }
        const yaEsta = new Set<string>(
          cargados.map(({ valor }) => valor.camionId),
        );
        return {
          clienteId: servicio.clienteId,
          camiones: cargados.map(({ valor }) => {
            const camion = porId.get(valor.camionId);
            return {
              id: valor.id,
              camionId: valor.camionId,
              patente: camion?.patenteTractor ?? "",
              cisterna: camion?.patenteCisterna ?? "",
              inspecciones: TIPOS_DE_INSPECCION.filter((tipo) =>
                valor.inspecciones.includes(tipo),
              ),
            };
          }),
          disponibles: delCliente
            .filter(({ id }) => !yaEsta.has(id))
            .map((c) => ({
              valor: c.id,
              texto:
                c.patenteCisterna === null
                  ? c.patenteTractor
                  : `${c.patenteTractor} · ${c.patenteCisterna}`,
            })),
          editable: admiteCarga(estado, "camiones"),
        };
      });
    },

    agregar(actor, servicioId, camionId) {
      return transaccional.ejecutar(async (repos) => {
        await prepararEscritura(repos, actor, servicioId, "camiones");
        const { valor: servicio } = await servicioVigente(repos, servicioId);
        const camion = (await repos.abm("Camion").buscarPorIds([camionId]))[0];
        if (
          camion === undefined ||
          camion.eliminadoEn !== undefined ||
          camion.valor.clienteId !== servicio.clienteId
        ) {
          return {
            ok: false,
            errores: { camionId: "Elegí un camión de este cliente." },
          };
        }
        const cargados = await repos.serviciosCamiones.listarDe(servicioId);
        if (cargados.some(({ valor }) => valor.camionId === camionId)) {
          return {
            ok: false,
            errores: { camionId: "Ese camión ya está en el servicio." },
          };
        }
        await repos.serviciosCamiones.crear(
          actor,
          crearAuditable(
            {
              id: identificadorDesde<string>(generadorId.generar()),
              servicioId,
              camionId,
              inspecciones: [...TIPOS_DE_INSPECCION],
            },
            actor,
            reloj,
          ),
        );
        return { ok: true };
      });
    },

    cambiarInspecciones(actor, id, inspecciones) {
      return transaccional.ejecutar(async (repos) => {
        const actual = await vigentePorId(
          repos.serviciosCamiones.buscarPorId,
          "ServicioCamion",
          id,
        );
        await prepararEscritura(
          repos,
          actor,
          actual.valor.servicioId,
          "camiones",
        );
        const pedidas = inspecciones.filter(esTipoDeInspeccion);
        const cambiado = marcarActualizado(
          actual,
          {
            ...actual.valor,
            inspecciones: TIPOS_DE_INSPECCION.filter((tipo) =>
              pedidas.includes(tipo),
            ),
          },
          actor,
          reloj,
        );
        if (!cambiado.ok) {
          throw nuevoError(catalogo.DOM_0009, {
            entidad: "ServicioCamion",
            id,
          });
        }
        await repos.serviciosCamiones.actualizar(
          actor,
          cambiado.valor,
          "actualizar",
        );
      });
    },

    quitar(actor, id) {
      return transaccional.ejecutar(async (repos) => {
        const actual = await vigentePorId(
          repos.serviciosCamiones.buscarPorId,
          "ServicioCamion",
          id,
        );
        await prepararEscritura(
          repos,
          actor,
          actual.valor.servicioId,
          "camiones",
        );
        const eliminado = marcarEliminado(actual, actor, reloj);
        if (!eliminado.ok) {
          throw nuevoError(catalogo.DOM_0009, {
            entidad: "ServicioCamion",
            id,
          });
        }
        await repos.serviciosCamiones.actualizar(
          actor,
          eliminado.valor,
          "eliminar",
        );
      });
    },
  };
}
