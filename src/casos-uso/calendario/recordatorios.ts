/**
 * Los recordatorios y reuniones propios del calendario (R15): se cargan a mano,
 * con o sin vínculo a un cliente o servicio, y entran en el calendario y en la
 * campana junto a lo que sale de los módulos.
 *
 * - Toda escritura recibe el `Actor` primero y corre entera en una transacción.
 *   Crea cualquier usuario activo; cambia y borra el responsable (quien lo
 *   creó) o un administrador. Uno «Solo yo» no lo ve ni lo cambia nadie más.
 * - Lo que la persona corrige vuelve por campo, no se lanza.
 * - «Hecho» vale para el recordatorio entero y solo si no se repite: uno que
 *   se repite se termina con «Terminar repetición» (`repetirHasta` = hoy).
 */

import { z } from "zod";
import {
  REPETICIONES,
  type RecordatorioParaExportar,
  TIPOS_DE_RECORDATORIO,
  type TipoDeRecordatorio,
} from "../../dominio/calendario/recordatorios.ts";
import type { Actor } from "../../dominio/compartido/actor.ts";
import {
  crearAuditable,
  marcarActualizado,
  marcarEliminado,
} from "../../dominio/compartido/auditable.ts";
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import { identificadorDesde } from "../../dominio/compartido/identificador.ts";
import { formatearISO, type Reloj } from "../../dominio/compartido/reloj.ts";
import type { GeneradorId } from "../../puertos/generador-id.ts";
import type {
  DatosRecordatorio,
  Recordatorio,
} from "../../puertos/repositorios/recordatorios.ts";
import type {
  RepositoriosEnTransaccion,
  Transaccional,
} from "../../puertos/repositorios/transaccion.ts";
import {
  type ErroresPorCampo,
  elegiblesDe,
  type OpcionesPorCampo,
  validarEscrito,
} from "../abm/abm.ts";
import type { CamposAbm, Escrito } from "../abm/definicion.ts";
import { opcional } from "../abm/validaciones.ts";
import { vigentePorId } from "../servicios/planificacion.ts";
import { exigirRol } from "../usuarios/reglas.ts";

/** Quién mira: su id y su rol. */
type QuienMira = { readonly id: string; readonly rol: string };

type Dependencias = {
  readonly transaccional: Transaccional;
  readonly reloj: Reloj;
  readonly generadorId: GeneradorId;
};

type Resultado =
  | { readonly ok: true; readonly id: string }
  | { readonly ok: false; readonly errores: ErroresPorCampo };

export type RecordatorioVisto = {
  readonly id: string;
  readonly titulo: string;
  readonly tipo: TipoDeRecordatorio;
  /** `aaaa-mm-dd`. */
  readonly fecha: string;
  readonly hora: string | null;
  readonly duracionMinutos: number | null;
  readonly lugar: string | null;
  readonly descripcion: string | null;
  readonly servicio: { readonly id: string; readonly codigo: string } | null;
  readonly cliente: { readonly id: string; readonly nombre: string } | null;
  /** El nombre (o el email) de su responsable. */
  readonly responsable: string;
  readonly compartido: boolean;
  readonly avisoDias: number;
  readonly repeticion: string;
  readonly repetirHasta: string | null;
  readonly hecho: boolean;
  /** Quien mira puede editarlo, tildarlo y borrarlo. */
  readonly puedeCambiar: boolean;
  /** Lo guardado, tal cual, para el formulario de edición. */
  readonly escrito: Escrito;
  readonly paraExportar: RecordatorioParaExportar;
};

export type CasosUsoRecordatorios = {
  /** Lo que se puede elegir en el formulario (clientes y servicios); `previos` es lo ya elegido. */
  elegibles(previos?: Escrito): Promise<OpcionesPorCampo>;
  /** El recordatorio, si existe y `quien` lo ve; si no, `DOM-0009`. */
  ver(quien: QuienMira, id: string): Promise<RecordatorioVisto>;
  crear(actor: Actor, escrito: Escrito): Promise<Resultado>;
  editar(actor: Actor, id: string, escrito: Escrito): Promise<Resultado>;
  /** La baja es lógica. */
  borrar(actor: Actor, id: string): Promise<void>;
  /** Tilda o destilda el hecho de uno que no se repite; en uno que se repite no hace nada. */
  marcarHecho(actor: Actor, id: string, hecho: boolean): Promise<void>;
  /** Fija `repetirHasta` en hoy: ya no ocurre después. */
  terminarRepeticion(actor: Actor, id: string): Promise<void>;
};

const TIPOS = TIPOS_DE_RECORDATORIO.map((valor) => ({
  valor,
  etiqueta: valor,
}));

export const CAMPOS_DE_RECORDATORIO: CamposAbm = [
  ["titulo", { tipo: "texto", etiqueta: "Título" }],
  [
    "tipo",
    {
      tipo: "opcion",
      etiqueta: "Tipo",
      opciones: TIPOS,
    },
  ],
  ["fecha", { tipo: "fecha", etiqueta: "Fecha" }],
  ["hora", { tipo: "texto", etiqueta: "Hora", opcional: true }],
  [
    "duracionMinutos",
    { tipo: "numero", etiqueta: "Duración", decimales: 0, opcional: true },
  ],
  ["lugar", { tipo: "texto", etiqueta: "Lugar o enlace", opcional: true }],
  ["descripcion", { tipo: "textoLargo", etiqueta: "Descripción" }],
  [
    "repeticion",
    {
      tipo: "opcion",
      etiqueta: "Se repite",
      opciones: REPETICIONES.map((valor) => ({ valor, etiqueta: valor })),
    },
  ],
  [
    "repetirHasta",
    { tipo: "fecha", etiqueta: "Repetir hasta", opcional: true },
  ],
  ["avisoDias", { tipo: "numero", etiqueta: "Avisar", decimales: 0 }],
  [
    "visibilidad",
    {
      tipo: "opcion",
      etiqueta: "Quién lo ve",
      opciones: [
        { valor: "todos", etiqueta: "Lo ven todos" },
        { valor: "yo", etiqueta: "Solo yo" },
      ],
    },
  ],
  [
    "clienteId",
    {
      tipo: "relacion",
      etiqueta: "Cliente",
      entidad: "Cliente",
      mostrar: "razonSocial",
    },
  ],
  ["servicioId", { tipo: "servicio", etiqueta: "Servicio" }],
];

const VALIDACION = z.object({
  titulo: z
    .string()
    .trim()
    .min(2, "Escribí al menos 2 letras.")
    .max(120, "No puede pasar de 120 caracteres."),
  tipo: z.enum(TIPOS_DE_RECORDATORIO),
  fecha: z.string(),
  hora: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Elegí una hora válida.")
    .nullable(),
  duracionMinutos: z
    .number()
    .int()
    .min(1, "Tiene que durar al menos 1 minuto.")
    .max(1440, "No puede pasar de un día.")
    .nullable(),
  lugar: opcional(200),
  descripcion: opcional(1000),
  repeticion: z.enum(REPETICIONES),
  repetirHasta: z.string().nullable(),
  avisoDias: z
    .number()
    .int()
    .min(0, "Entre 0 y 30 días.")
    .max(30, "Entre 0 y 30 días."),
  visibilidad: z.enum(["todos", "yo"]),
  clienteId: z.string().nullable(),
  servicioId: z.string().nullable(),
});

const esquemaId = z.uuid();

function esAdministrador(
  repos: RepositoriosEnTransaccion,
  actor: Actor,
): Promise<boolean> {
  return actor.tipo === "persona"
    ? repos.usuarios
        .buscarPorId(actor.usuarioId)
        .then((usuario) => usuario?.valor.rol === "administrador")
    : Promise.resolve(false);
}

const ve = (quien: QuienMira, { valor }: Recordatorio): boolean =>
  valor.compartido || valor.responsableId === quien.id;

/** Lo guardado como lo escribe el formulario. */
function escritoDe(d: DatosRecordatorio): Escrito {
  return {
    titulo: d.titulo,
    tipo: d.tipo,
    fecha: d.fecha,
    hora: d.hora ?? "",
    duracionMinutos:
      d.duracionMinutos === null ? "" : String(d.duracionMinutos),
    lugar: d.lugar ?? "",
    descripcion: d.descripcion ?? "",
    repeticion: d.repeticion,
    repetirHasta: d.repetirHasta ?? "",
    avisoDias: String(d.avisoDias),
    visibilidad: d.compartido ? "todos" : "yo",
    clienteId: d.clienteId ?? "",
    servicioId: d.servicioId ?? "",
  };
}

export function crearCasosUsoRecordatorios({
  transaccional,
  reloj,
  generadorId,
}: Dependencias): CasosUsoRecordatorios {
  const hoy = () => formatearISO(reloj.ahora()).slice(0, 10);

  /** Valida lo escrito; los datos (sin responsable ni «hecho en») o lo que hay que corregir. */
  async function validar(
    repos: RepositoriosEnTransaccion,
    escrito: Escrito,
  ): Promise<
    | {
        readonly ok: true;
        readonly datos: Omit<DatosRecordatorio, "responsableId" | "hechoEn">;
      }
    | { readonly ok: false; readonly errores: ErroresPorCampo }
  > {
    const validado = validarEscrito(
      CAMPOS_DE_RECORDATORIO,
      VALIDACION,
      escrito,
    );
    if (!validado.ok) {
      return validado;
    }
    const { visibilidad, ...v } = validado.datos;
    const errores: Record<string, string> = {};
    if (
      v.repeticion !== "no" &&
      v.repetirHasta !== null &&
      v.repetirHasta < v.fecha
    ) {
      errores.repetirHasta = "Tiene que ser el día de la fecha o después.";
    }
    if (v.servicioId !== null) {
      const servicio = esquemaId.safeParse(v.servicioId).success
        ? await repos.servicios.buscarPorId(v.servicioId)
        : null;
      if (servicio === null || servicio.eliminadoEn !== undefined) {
        errores.servicioId = "Ese servicio ya no existe.";
      }
    }
    if (v.clienteId !== null) {
      const cliente = esquemaId.safeParse(v.clienteId).success
        ? (await repos.abm("Cliente").buscarPorIds([v.clienteId]))[0]
        : undefined;
      if (cliente === undefined || cliente.eliminadoEn !== undefined) {
        errores.clienteId = "Ese cliente ya no existe.";
      }
    }
    if (Object.keys(errores).length > 0) {
      return { ok: false, errores };
    }
    const repite = v.repeticion !== "no";
    return {
      ok: true,
      datos: {
        ...v,
        duracionMinutos: v.hora === null ? null : v.duracionMinutos,
        repetirHasta: repite ? v.repetirHasta : null,
        compartido: visibilidad === "todos",
      },
    };
  }

  /** El recordatorio vigente que `actor` puede cambiar. */
  async function paraCambiar(
    repos: RepositoriosEnTransaccion,
    actor: Actor,
    id: string,
  ): Promise<Recordatorio> {
    await exigirRol(
      repos.usuarios,
      actor,
      ["administrador", "operador"],
      catalogo.AUT_0009,
    );
    const actual = await vigentePorId(
      repos.recordatorios.buscarPorId,
      "Recordatorio",
      id,
    );
    const propio =
      actor.tipo === "persona" &&
      actual.valor.responsableId === actor.usuarioId;
    if (!propio) {
      // Uno de uso personal no lo ve nadie más, ni un administrador.
      if (!actual.valor.compartido) {
        throw nuevoError(catalogo.DOM_0009, { entidad: "Recordatorio", id });
      }
      if (!(await esAdministrador(repos, actor))) {
        throw nuevoError(catalogo.AUT_0010, { id });
      }
    }
    return actual;
  }

  async function guardarCambio(
    repos: RepositoriosEnTransaccion,
    actor: Actor,
    actual: Recordatorio,
    cambio: Partial<DatosRecordatorio>,
  ): Promise<void> {
    const cambiado = marcarActualizado(
      actual,
      { ...actual.valor, ...cambio },
      actor,
      reloj,
    );
    if (!cambiado.ok) {
      throw nuevoError(catalogo.DOM_0009, {
        entidad: "Recordatorio",
        id: actual.valor.id,
      });
    }
    await repos.recordatorios.actualizar(actor, cambiado.valor, "actualizar");
  }

  return {
    elegibles(previos = {}) {
      return transaccional.ejecutar((repos) =>
        // Lo que se dejó vacío no es una elección previa.
        elegiblesDe(
          repos,
          CAMPOS_DE_RECORDATORIO,
          Object.fromEntries(
            Object.entries(previos).filter(([, valor]) => valor !== ""),
          ),
        ),
      );
    },

    ver(quien, id) {
      return transaccional.ejecutar(async (repos) => {
        const hallado = esquemaId.safeParse(id).success
          ? await repos.recordatorios.conVinculos(id)
          : null;
        if (hallado === null || !ve(quien, hallado.registro)) {
          throw nuevoError(catalogo.DOM_0009, { entidad: "Recordatorio", id });
        }
        const { valor } = hallado.registro;
        const responsable = await repos.usuarios.buscarPorId(
          identificadorDesde<"Usuario">(valor.responsableId),
        );
        const tipo =
          TIPOS_DE_RECORDATORIO.find((t) => t === valor.tipo) ?? "otro";
        return {
          id: valor.id,
          titulo: valor.titulo,
          tipo,
          fecha: valor.fecha,
          hora: valor.hora,
          duracionMinutos: valor.duracionMinutos,
          lugar: valor.lugar,
          descripcion: valor.descripcion,
          servicio: hallado.servicio,
          cliente: hallado.cliente,
          responsable:
            responsable?.valor.nombre ?? responsable?.valor.email ?? "",
          compartido: valor.compartido,
          avisoDias: valor.avisoDias,
          repeticion: valor.repeticion,
          repetirHasta: valor.repetirHasta,
          hecho: valor.hechoEn !== null,
          puedeCambiar:
            valor.responsableId === quien.id ||
            (valor.compartido && quien.rol === "administrador"),
          escrito: escritoDe(valor),
          paraExportar: {
            id: valor.id,
            titulo: valor.titulo,
            fecha: valor.fecha,
            hora: valor.hora,
            duracionMinutos: valor.duracionMinutos,
            lugar: valor.lugar,
            descripcion: valor.descripcion,
            repeticion: valor.repeticion,
            repetirHasta: valor.repetirHasta,
          },
        };
      });
    },

    crear(actor, escrito) {
      return transaccional.ejecutar(async (repos) => {
        await exigirRol(
          repos.usuarios,
          actor,
          ["administrador", "operador"],
          catalogo.AUT_0009,
        );
        const validado = await validar(repos, escrito);
        if (!validado.ok) {
          return validado;
        }
        const id = identificadorDesde<string>(generadorId.generar());
        await repos.recordatorios.crear(
          actor,
          crearAuditable(
            {
              ...validado.datos,
              id,
              // `exigirRol` solo deja pasar a una persona.
              responsableId: actor.tipo === "persona" ? actor.usuarioId : "",
              hechoEn: null,
            },
            actor,
            reloj,
          ),
        );
        return { ok: true, id };
      });
    },

    editar(actor, id, escrito) {
      return transaccional.ejecutar(async (repos) => {
        const actual = await paraCambiar(repos, actor, id);
        const validado = await validar(repos, escrito);
        if (!validado.ok) {
          return validado;
        }
        await guardarCambio(repos, actor, actual, {
          ...validado.datos,
          // Si pasó a repetirse, el «hecho» ya no vale.
          hechoEn:
            validado.datos.repeticion === "no" ? actual.valor.hechoEn : null,
        });
        return { ok: true, id };
      });
    },

    borrar(actor, id) {
      return transaccional.ejecutar(async (repos) => {
        const actual = await paraCambiar(repos, actor, id);
        const eliminado = marcarEliminado(actual, actor, reloj);
        if (!eliminado.ok) {
          throw nuevoError(catalogo.DOM_0009, { entidad: "Recordatorio", id });
        }
        await repos.recordatorios.actualizar(
          actor,
          eliminado.valor,
          "eliminar",
        );
      });
    },

    marcarHecho(actor, id, hecho) {
      return transaccional.ejecutar(async (repos) => {
        const actual = await paraCambiar(repos, actor, id);
        if (actual.valor.repeticion !== "no") {
          return;
        }
        await guardarCambio(repos, actor, actual, {
          hechoEn: hecho ? formatearISO(reloj.ahora()) : null,
        });
      });
    },

    terminarRepeticion(actor, id) {
      return transaccional.ejecutar(async (repos) => {
        const actual = await paraCambiar(repos, actor, id);
        if (actual.valor.repeticion === "no") {
          return;
        }
        const dia = hoy();
        await guardarCambio(repos, actor, actual, {
          repetirHasta:
            dia.localeCompare(actual.valor.fecha) < 0
              ? actual.valor.fecha
              : dia,
        });
      });
    },
  };
}
