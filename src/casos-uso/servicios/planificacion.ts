/**
 * Los hitos y los recursos de un servicio (F3-02). Todo es opcional y se carga
 * en «Adjudicado» y en «En ejecución»; tildar un hito, solo en «En
 * ejecución». Afuera es `DOM-0018`. Los hitos se reordenan y se quitan mientras
 * no estén realizados (`DOM-0039`) y se copian de una plantilla (F6-02). El responsable y la fecha estimada de
 * inicio se cambian al editar el servicio (`servicios.ts`), con la misma regla.
 *
 * - Toda escritura recibe el `Actor` primero, exige un rol que escriba
 *   (`AUT-0009`) y corre entera en una transacción, con la fila del servicio
 *   tomada.
 * - Lo que la persona corrige vuelve por campo, no se lanza.
 */

import { z } from "zod";
import type { Actor } from "../../dominio/compartido/actor.ts";
import {
  crearAuditable,
  marcarActualizado,
  marcarEliminado,
} from "../../dominio/compartido/auditable.ts";
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import { identificadorDesde } from "../../dominio/compartido/identificador.ts";
import {
  crearImporte,
  formatearImporte,
  formatearMonto,
} from "../../dominio/compartido/importe.ts";
import { formatearISO, type Reloj } from "../../dominio/compartido/reloj.ts";
import {
  admiteCarga,
  admiteFactura,
  type Carga,
  cicloServicio,
} from "../../dominio/servicios/estados.ts";
import {
  avisoDeSumaDeHitos,
  type BaseDeHitos,
  type CobroDeHito,
  leerCobro,
  montoDeHito,
  partirHitoDePlantilla,
  textoDePorcentaje,
} from "../../dominio/servicios/hitos-cobrables.ts";
import type { GeneradorId } from "../../puertos/generador-id.ts";
import type { RegistroDe } from "../../puertos/repositorios/abm.ts";
import type {
  DatosHito,
  DatosRecurso,
  Hito,
} from "../../puertos/repositorios/planificacion.ts";
import type {
  RepositoriosEnTransaccion,
  Transaccional,
} from "../../puertos/repositorios/transaccion.ts";
import {
  type ErroresPorCampo,
  elegiblesDe,
  nombresDeActores,
  type OpcionesPorCampo,
  relacionesRotas,
  TODAS,
  validarEscrito,
} from "../abm/abm.ts";
import {
  type CamposAbm,
  diaConBarras,
  type Escrito,
  type OpcionAbm,
} from "../abm/definicion.ts";
import { obligatorio, opcional } from "../abm/validaciones.ts";
import { exigirRol } from "../usuarios/reglas.ts";
import { exigirEtapa, historialDe } from "./ciclo.ts";
import { totalConAmpliaciones } from "./ordenes-de-compra.ts";
import {
  agregarRecursosDeLineas,
  ROLES_QUE_ESCRIBEN_SERVICIOS,
  servicioVigente,
  servicioVigenteBloqueado,
} from "./servicios.ts";

const esquemaId = z.uuid();

type Dependencias = {
  readonly transaccional: Transaccional;
  readonly reloj: Reloj;
  readonly generadorId: GeneradorId;
};

type Resultado =
  | { readonly ok: true }
  | { readonly ok: false; readonly errores: ErroresPorCampo };

export type DetalleDePlanificacion = {
  readonly hitos: readonly {
    readonly id: string;
    readonly texto: string;
    /** H1: lo que se cobra (`null` si no se cobra). */
    readonly cobro: {
      /** `USD 1.200,00` o `30 %`. */
      readonly etiqueta: string;
      /** El importe en plata, si se sabe (un porcentaje sin OC ni cotización no lo tiene). */
      readonly monto: string | null;
      /** Para la factura de este hito: el monto escrito (`1.200,00`) y su moneda. */
      readonly paraFactura: {
        readonly importe: string;
        readonly moneda: string;
      } | null;
    } | null;
    /** Lo guardado, tal cual, para editarlo en el lugar. */
    readonly escrito: Readonly<Record<string, string>>;
    /** `null` si todavía no se hizo. */
    readonly realizado: {
      /** dd/mm/aaaa. */
      readonly fecha: string;
      /** El email de quien lo tildó. */
      readonly autor: string;
    } | null;
  }[];
  readonly recursos: readonly {
    readonly id: string;
    readonly tipo: string;
    /** La patente del tractor si es un camión; si no, la descripción. */
    readonly detalle: string;
    /** En qué grupo se muestra: las personas son «Humanos»; lo demás, «Materiales». */
    readonly grupo: "humanos" | "materiales";
    /** Solo un material la lleva; vacía si no se cargó. */
    readonly cantidad: string;
    /** dd/mm/aaaa; vacío si no se cargó. */
    readonly desde: string;
    readonly hasta: string;
    /** Lo guardado, tal cual, para editarlo en el lugar. */
    readonly escrito: Readonly<Record<string, string>>;
  }[];
  /** Las plantillas que se pueden aplicar: primero las del tipo del servicio y después las genéricas. */
  readonly plantillas: readonly {
    readonly id: string;
    readonly nombre: string;
  }[];
  /** Las plantillas de recursos que se pueden aplicar: primero las del tipo del servicio y después las genéricas. */
  readonly plantillasDeRecursos: readonly {
    readonly id: string;
    readonly nombre: string;
  }[];
  /** ¿La etapa actual admite cargar hitos y recursos? */
  readonly planificable: boolean;
  /** ¿Admite tildar hitos? */
  readonly tildable: boolean;
  /** H1: ¿se puede emitir ya una factura por un hito hecho? (la etapa y la modalidad lo admiten). */
  readonly facturable: boolean;
  /** H1: en «por hitos», la suma de lo que se cobra no cierra con la OC (o la cotización); un aviso suave. */
  readonly avisoDeCobros: string | null;
};

export type CasosUsoPlanificacion = {
  ver(servicioId: string): Promise<DetalleDePlanificacion>;
  crearHito(
    actor: Actor,
    servicioId: string,
    escrito: Escrito,
  ): Promise<Resultado>;
  /** Cambia el texto del hito; `DOM-0039` si ya está realizado. */
  guardarHito(actor: Actor, id: string, escrito: Escrito): Promise<Resultado>;
  /** Quita el hito; `DOM-0039` si ya está realizado. */
  marcarEliminadoHito(actor: Actor, id: string): Promise<void>;
  /** Intercambia el lugar del hito con el de arriba o el de abajo; `DOM-0039` si ya está realizado. */
  cambiarOrdenDeHito(
    actor: Actor,
    id: string,
    sentido: "subir" | "bajar",
  ): Promise<void>;
  /**
   * Copia los hitos de la plantilla al final de los del servicio, como hitos
   * propios: cambiar la plantilla después no los toca.
   */
  crearHitosDePlantilla(
    actor: Actor,
    servicioId: string,
    plantillaId: string,
  ): Promise<void>;
  /**
   * Copia los recursos de la plantilla al final de los del servicio, como
   * recursos propios y sin fechas: cambiar la plantilla después no los toca.
   */
  crearRecursosDePlantilla(
    actor: Actor,
    servicioId: string,
    plantillaId: string,
  ): Promise<void>;
  /** Tilda el hito (con la fecha de hoy y quien lo tilda) o lo destilda. */
  cambiarRealizadoDeHito(
    actor: Actor,
    id: string,
    realizado: boolean,
  ): Promise<void>;
  formularioDeRecurso(): Promise<{
    readonly campos: CamposAbm;
    readonly elegibles: OpcionesPorCampo;
    readonly escrito: Escrito;
  }>;
  crearRecurso(
    actor: Actor,
    servicioId: string,
    escrito: Escrito,
  ): Promise<Resultado>;
  /** Cambia los datos del recurso, con las mismas reglas que el alta. */
  guardarRecurso(
    actor: Actor,
    id: string,
    escrito: Escrito,
  ): Promise<Resultado>;
  marcarEliminadoRecurso(actor: Actor, id: string): Promise<void>;
};

export const CAMPOS_DE_HITO: CamposAbm = [
  ["texto", { tipo: "texto", etiqueta: "Hito" }],
  [
    "cobro",
    {
      tipo: "opcion",
      etiqueta: "Se cobra",
      opciones: [
        { valor: "importe", etiqueta: "Por importe" },
        { valor: "porcentaje", etiqueta: "Por porcentaje" },
      ],
      opcional: true,
    },
  ],
  [
    "cobroMoneda",
    {
      tipo: "opcion",
      etiqueta: "Moneda",
      opciones: [
        { valor: "ARS", etiqueta: "ARS" },
        { valor: "USD", etiqueta: "USD" },
      ],
      opcional: true,
    },
  ],
  ["cobroImporte", { tipo: "texto", etiqueta: "Importe", opcional: true }],
  [
    "cobroPorcentaje",
    { tipo: "texto", etiqueta: "Porcentaje", opcional: true },
  ],
];

const VALIDACION_DE_HITO = z.object({
  texto: obligatorio("el hito", 200),
  cobro: z.string().nullable(),
  cobroMoneda: z.string().nullable(),
  cobroImporte: z.string().nullable(),
  cobroPorcentaje: z.string().nullable(),
});

/** Texto y cobro de un hito escrito: los errores por campo, o los datos. */
function leerHito(escrito: Escrito):
  | {
      readonly ok: true;
      readonly texto: string;
      readonly cobro: CobroDeHito | null;
    }
  | { readonly ok: false; readonly errores: ErroresPorCampo } {
  const validado = validarEscrito(CAMPOS_DE_HITO, VALIDACION_DE_HITO, escrito);
  if (!validado.ok) {
    return validado;
  }
  const { texto, cobro, cobroMoneda, cobroImporte, cobroPorcentaje } =
    validado.datos;
  const leido = leerCobro({
    cobro,
    moneda: cobroMoneda,
    importe: cobroImporte,
    porcentaje: cobroPorcentaje,
  });
  return leido.ok
    ? { ok: true, texto, cobro: leido.cobro }
    : { ok: false, errores: leido.errores };
}

/** Lo que se muestra de lo que se cobra: `USD 1.200,00` o `30 %`. */
function etiquetaDeCobro(cobro: CobroDeHito): string {
  return cobro.tipo === "importe"
    ? formatearImporte(crearImporte(cobro.centavos, cobro.moneda))
    : `${textoDePorcentaje(cobro.centesimas)} %`;
}

/** El hito como se edita en el lugar. */
function escritoDeHito(texto: string, cobro: CobroDeHito | null) {
  return {
    texto,
    cobro: cobro?.tipo ?? "",
    cobroMoneda: cobro?.tipo === "importe" ? cobro.moneda : "ARS",
    cobroImporte:
      cobro?.tipo === "importe"
        ? formatearMonto(crearImporte(cobro.centavos, cobro.moneda))
        : "",
    cobroPorcentaje:
      cobro?.tipo === "porcentaje" ? textoDePorcentaje(cobro.centesimas) : "",
  };
}

const TIPOS_DE_RECURSO: readonly OpcionAbm[] = [
  { valor: "persona", etiqueta: "Persona" },
  { valor: "equipo", etiqueta: "Equipo" },
  { valor: "material", etiqueta: "Material" },
];

export const CAMPOS_DE_RECURSO: CamposAbm = [
  ["tipo", { tipo: "opcion", etiqueta: "Tipo", opciones: TIPOS_DE_RECURSO }],
  ["descripcion", { tipo: "texto", etiqueta: "Descripción", opcional: true }],
  ["cantidad", { tipo: "texto", etiqueta: "Cantidad", opcional: true }],
  ["desde", { tipo: "fecha", etiqueta: "Desde", opcional: true }],
  ["hasta", { tipo: "fecha", etiqueta: "Hasta", opcional: true }],
];

// Los camiones no son recursos: son del cliente y van aparte (`camiones-del-servicio.ts`, R11).
const VALIDACION_DE_RECURSO: z.ZodType<
  Omit<DatosRecurso, "servicioId" | "camionId">
> = z
  .object({
    tipo: z.enum(["persona", "equipo", "material"], "Elegí el tipo."),
    descripcion: opcional(200),
    cantidad: opcional(100),
    desde: z.string().nullable(),
    hasta: z.string().nullable(),
  })
  .superRefine((recurso, contexto) => {
    const errores = [
      [recurso.descripcion === null, "descripcion", "Escribí la descripción."],
      [
        recurso.tipo !== "material" && recurso.cantidad !== null,
        "cantidad",
        "Solo un material lleva cantidad: dejala vacía.",
      ],
      [
        // Dos días `aaaa-mm-dd` se comparan como texto.
        recurso.desde !== null &&
          recurso.hasta !== null &&
          recurso.hasta < recurso.desde,
        "hasta",
        "No puede ser anterior a «Desde».",
      ],
    ] as const;
    for (const [hay, path, message] of errores) {
      if (hay) {
        contexto.addIssue({ code: "custom", path: [path], message });
      }
    }
  });

/** Un día `aaaa-mm-dd` como se muestra; vacío si no se cargó. */
function aTexto(dia: string | null): string {
  return dia === null ? "" : diaConBarras(dia);
}

/** El registro con ese id; `DOM-0009` si no existe o ya está dado de baja. */
export async function vigentePorId<D>(
  buscar: (id: string) => Promise<RegistroDe<D> | null>,
  entidad: string,
  id: string,
): Promise<RegistroDe<D>> {
  const registro = esquemaId.safeParse(id).success ? await buscar(id) : null;
  if (registro === null || registro.eliminadoEn !== undefined) {
    throw nuevoError(catalogo.DOM_0009, { entidad, id });
  }
  return registro;
}

/** `DOM-0039` si el hito ya se hizo: un hito realizado no se quita ni se reordena. */
function exigirNoRealizado(hito: Hito["valor"]): void {
  if (hito.realizadoEn !== null) {
    throw nuevoError(catalogo.DOM_0039, { id: hito.id });
  }
}

/** Las plantillas vigentes del tipo del servicio y, después, las genéricas; las de otro tipo no se ofrecen. */
async function plantillasOfrecidas(
  repos: RepositoriosEnTransaccion,
  tipoServicioId: string,
  entidad: "PlantillaHitos" | "PlantillaRecursos" = "PlantillaHitos",
) {
  const { registros } = await repos.abm(entidad).listar({
    buscaEn: [],
    filtros: [],
    marcadas: [],
    periodo: null,
    orden: "nombre",
    direccion: "asc",
    saltear: 0,
    cantidad: TODAS,
  });
  return [tipoServicioId, null].flatMap((tipo) =>
    registros.flatMap(({ valor }) =>
      valor.tipoServicioId === tipo
        ? [{ id: valor.id, nombre: valor.nombre }]
        : [],
    ),
  );
}

/** Un hito nuevo: su texto y, si se cobra, cuánto. */
export type HitoNuevo = {
  readonly texto: string;
  readonly cobro: CobroDeHito | null;
};

/** Crea los hitos al final de los que ya tiene el servicio; nunca toca los existentes. */
export async function agregarHitosAlServicio(
  actor: Actor,
  repos: RepositoriosEnTransaccion,
  reloj: Reloj,
  generadorId: GeneradorId,
  servicioId: string,
  nuevos: readonly HitoNuevo[],
): Promise<void> {
  const ultimo = (await repos.hitos.listarDe(servicioId)).at(-1);
  for (const [posicion, { texto, cobro }] of nuevos.entries()) {
    await repos.hitos.crear(
      actor,
      crearAuditable(
        {
          texto,
          servicioId,
          orden: (ultimo?.valor.orden ?? 0) + posicion + 1,
          realizadoEn: null,
          realizadoPor: null,
          cobro,
          id: identificadorDesde<string>(generadorId.generar()),
        },
        actor,
        reloj,
      ),
    );
  }
}

/** La base de los porcentajes: la orden de compra vigente con sus ampliaciones o, si no hay, la cotización vigente. */
async function baseDeHitos(
  repos: RepositoriosEnTransaccion,
  servicioId: string,
): Promise<BaseDeHitos | null> {
  const orden = await repos.ordenesCompra.vigenteDe(servicioId);
  if (orden !== undefined) {
    return { importe: await totalConAmpliaciones(repos, orden), de: "orden" };
  }
  const [vigente] = await repos.cotizaciones.listarDe(servicioId);
  return vigente === undefined
    ? null
    : { importe: vigente.valor.importe, de: "cotizacion" };
}

/** Rol, servicio tomado y etapa: lo que toda escritura exige antes de mirar lo escrito. */
export async function prepararEscritura(
  repos: RepositoriosEnTransaccion,
  actor: Actor,
  servicioId: string,
  carga: Carga,
) {
  await exigirRol(
    repos.usuarios,
    actor,
    ROLES_QUE_ESCRIBEN_SERVICIOS,
    catalogo.AUT_0009,
  );
  await servicioVigenteBloqueado(repos, servicioId);
  await exigirEtapa(repos, servicioId, carga);
}

export function crearCasosUsoPlanificacion({
  transaccional,
  reloj,
  generadorId,
}: Dependencias): CasosUsoPlanificacion {
  const nuevoId = () => identificadorDesde<string>(generadorId.generar());

  /** Crea los hitos al final de los que ya tiene el servicio. */
  function agregarHitos(
    actor: Actor,
    repos: RepositoriosEnTransaccion,
    servicioId: string,
    nuevos: readonly HitoNuevo[],
  ): Promise<void> {
    return agregarHitosAlServicio(
      actor,
      repos,
      reloj,
      generadorId,
      servicioId,
      nuevos,
    );
  }

  /** El hito con otro lugar en la lista. */
  async function guardarOrden(
    actor: Actor,
    repos: RepositoriosEnTransaccion,
    hito: RegistroDe<DatosHito>,
    orden: number,
  ): Promise<void> {
    const cambiado = marcarActualizado(
      hito,
      { ...hito.valor, orden },
      actor,
      reloj,
    );
    if (!cambiado.ok) {
      throw nuevoError(catalogo.DOM_0009, {
        entidad: "Hito",
        id: hito.valor.id,
      });
    }
    await repos.hitos.actualizar(actor, cambiado.valor, "actualizar");
  }

  return {
    ver(servicioId) {
      return transaccional.ejecutar(async (repos) => {
        const servicio = await servicioVigente(repos, servicioId);
        const estado = cicloServicio.estadoActual(
          await historialDe(repos, servicioId),
        );
        const planificable = admiteCarga(estado, "planificacion");
        const quien = await nombresDeActores(repos);
        const recursos = await repos.recursos.listarDe(servicioId);
        const base = await baseDeHitos(repos, servicioId);
        const listaDeHitos = await repos.hitos.listarDe(servicioId);
        const modalidad = servicio.valor.modalidadFacturacion;
        return {
          hitos: listaDeHitos.map(({ valor: hito }) => ({
            id: hito.id,
            texto: hito.texto,
            cobro:
              hito.cobro === null
                ? null
                : (() => {
                    const monto = montoDeHito(hito.cobro, base);
                    return {
                      etiqueta: etiquetaDeCobro(hito.cobro),
                      monto:
                        monto === null || hito.cobro.tipo === "importe"
                          ? null
                          : formatearImporte(monto),
                      paraFactura:
                        monto === null
                          ? null
                          : {
                              importe: formatearMonto(monto),
                              moneda: monto.moneda,
                            },
                    };
                  })(),
            escrito: escritoDeHito(hito.texto, hito.cobro),
            realizado:
              hito.realizadoEn === null || hito.realizadoPor === null
                ? null
                : {
                    fecha: diaConBarras(hito.realizadoEn),
                    autor: quien(hito.realizadoPor),
                  },
          })),
          recursos: recursos.map(({ valor: recurso }) => ({
            id: recurso.id,
            tipo:
              TIPOS_DE_RECURSO.find(({ valor: t }) => t === recurso.tipo)
                ?.etiqueta ?? recurso.tipo,
            detalle: recurso.descripcion ?? "",
            grupo: recurso.tipo === "persona" ? "humanos" : "materiales",
            cantidad: recurso.cantidad ?? "",
            desde: aTexto(recurso.desde),
            hasta: aTexto(recurso.hasta),
            escrito: {
              tipo: recurso.tipo,
              descripcion: recurso.descripcion ?? "",
              cantidad: recurso.cantidad ?? "",
              desde: recurso.desde ?? "",
              hasta: recurso.hasta ?? "",
            },
          })),
          plantillas: planificable
            ? await plantillasOfrecidas(repos, servicio.valor.tipoServicioId)
            : [],
          plantillasDeRecursos: planificable
            ? await plantillasOfrecidas(
                repos,
                servicio.valor.tipoServicioId,
                "PlantillaRecursos",
              )
            : [],
          planificable,
          tildable: admiteCarga(estado, "tildarHito"),
          facturable: modalidad !== null && admiteFactura(estado, modalidad),
          avisoDeCobros:
            modalidad === "por_hitos"
              ? avisoDeSumaDeHitos(
                  listaDeHitos.map(({ valor }) => valor.cobro),
                  base,
                )
              : null,
        };
      });
    },

    crearHito(actor, servicioId, escrito) {
      return transaccional.ejecutar(async (repos) => {
        await prepararEscritura(repos, actor, servicioId, "planificacion");
        const leido = leerHito(escrito);
        if (!leido.ok) {
          return leido;
        }
        await agregarHitos(actor, repos, servicioId, [
          { texto: leido.texto, cobro: leido.cobro },
        ]);
        return { ok: true };
      });
    },

    guardarHito(actor, id, escrito) {
      return transaccional.ejecutar(async (repos) => {
        const actual = await vigentePorId(repos.hitos.buscarPorId, "Hito", id);
        await prepararEscritura(
          repos,
          actor,
          actual.valor.servicioId,
          "planificacion",
        );
        exigirNoRealizado(actual.valor);
        const leido = leerHito(escrito);
        if (!leido.ok) {
          return leido;
        }
        const cambiado = marcarActualizado(
          actual,
          { ...actual.valor, texto: leido.texto, cobro: leido.cobro },
          actor,
          reloj,
        );
        if (!cambiado.ok) {
          throw nuevoError(catalogo.DOM_0009, { entidad: "Hito", id });
        }
        await repos.hitos.actualizar(actor, cambiado.valor, "actualizar");
        return { ok: true };
      });
    },

    marcarEliminadoHito(actor, id) {
      return transaccional.ejecutar(async (repos) => {
        const actual = await vigentePorId(repos.hitos.buscarPorId, "Hito", id);
        await prepararEscritura(
          repos,
          actor,
          actual.valor.servicioId,
          "planificacion",
        );
        exigirNoRealizado(actual.valor);
        const eliminado = marcarEliminado(actual, actor, reloj);
        if (!eliminado.ok) {
          throw nuevoError(catalogo.DOM_0009, { entidad: "Hito", id });
        }
        await repos.hitos.actualizar(actor, eliminado.valor, "eliminar");
      });
    },

    cambiarOrdenDeHito(actor, id, sentido) {
      return transaccional.ejecutar(async (repos) => {
        const actual = await vigentePorId(repos.hitos.buscarPorId, "Hito", id);
        const { servicioId } = actual.valor;
        await prepararEscritura(repos, actor, servicioId, "planificacion");
        exigirNoRealizado(actual.valor);
        const hitos = await repos.hitos.listarDe(servicioId);
        const lugar = hitos.findIndex(({ valor }) => valor.id === id);
        const vecino = hitos[lugar + (sentido === "subir" ? -1 : 1)];
        if (vecino === undefined) {
          return;
        }
        await guardarOrden(actor, repos, actual, vecino.valor.orden);
        await guardarOrden(actor, repos, vecino, actual.valor.orden);
      });
    },

    crearHitosDePlantilla(actor, servicioId, plantillaId) {
      return transaccional.ejecutar(async (repos) => {
        await prepararEscritura(repos, actor, servicioId, "planificacion");
        const plantilla = await vigentePorId(
          repos.abm("PlantillaHitos").buscarPorId,
          "PlantillaHitos",
          plantillaId,
        );
        await agregarHitos(
          actor,
          repos,
          servicioId,
          plantilla.valor.hitos.map((escrito) => {
            const { texto, centesimas } = partirHitoDePlantilla(escrito);
            return {
              texto,
              cobro:
                centesimas === null
                  ? null
                  : ({ tipo: "porcentaje", centesimas } as const),
            };
          }),
        );
      });
    },

    crearRecursosDePlantilla(actor, servicioId, plantillaId) {
      return transaccional.ejecutar(async (repos) => {
        await prepararEscritura(repos, actor, servicioId, "planificacion");
        const plantilla = await vigentePorId(
          repos.abm("PlantillaRecursos").buscarPorId,
          "PlantillaRecursos",
          plantillaId,
        );
        await agregarRecursosDeLineas(
          actor,
          repos,
          reloj,
          generadorId,
          servicioId,
          plantilla.valor.recursos,
        );
      });
    },

    cambiarRealizadoDeHito(actor, id, realizado) {
      return transaccional.ejecutar(async (repos) => {
        const actual = await vigentePorId(repos.hitos.buscarPorId, "Hito", id);
        await prepararEscritura(
          repos,
          actor,
          actual.valor.servicioId,
          "tildarHito",
        );
        // Tildar uno ya tildado no le cambia la fecha ni el autor.
        if ((actual.valor.realizadoEn !== null) === realizado) {
          return;
        }
        const cambiado = marcarActualizado(
          actual,
          {
            ...actual.valor,
            realizadoEn: realizado
              ? formatearISO(reloj.ahora()).slice(0, 10)
              : null,
            realizadoPor: realizado ? actor : null,
          },
          actor,
          reloj,
        );
        if (!cambiado.ok) {
          throw nuevoError(catalogo.DOM_0009, { entidad: "Hito", id });
        }
        await repos.hitos.actualizar(actor, cambiado.valor, "actualizar");
      });
    },

    formularioDeRecurso() {
      return transaccional.ejecutar(async (repos) => ({
        campos: CAMPOS_DE_RECURSO,
        elegibles: await elegiblesDe(repos, CAMPOS_DE_RECURSO, {}),
        escrito: { tipo: "persona" },
      }));
    },

    crearRecurso(actor, servicioId, escrito) {
      return transaccional.ejecutar(async (repos) => {
        await prepararEscritura(repos, actor, servicioId, "planificacion");
        const validado = validarEscrito(
          CAMPOS_DE_RECURSO,
          VALIDACION_DE_RECURSO,
          escrito,
        );
        if (!validado.ok) {
          return validado;
        }
        const errores = await relacionesRotas(
          repos,
          CAMPOS_DE_RECURSO,
          validado.datos,
          {},
        );
        if (Object.keys(errores).length > 0) {
          return { ok: false, errores };
        }
        await repos.recursos.crear(
          actor,
          crearAuditable(
            { ...validado.datos, camionId: null, servicioId, id: nuevoId() },
            actor,
            reloj,
          ),
        );
        return { ok: true };
      });
    },

    guardarRecurso(actor, id, escrito) {
      return transaccional.ejecutar(async (repos) => {
        const actual = await vigentePorId(
          repos.recursos.buscarPorId,
          "Recurso",
          id,
        );
        await prepararEscritura(
          repos,
          actor,
          actual.valor.servicioId,
          "planificacion",
        );
        const validado = validarEscrito(
          CAMPOS_DE_RECURSO,
          VALIDACION_DE_RECURSO,
          escrito,
        );
        if (!validado.ok) {
          return validado;
        }
        const errores = await relacionesRotas(
          repos,
          CAMPOS_DE_RECURSO,
          validado.datos,
          {},
        );
        if (Object.keys(errores).length > 0) {
          return { ok: false, errores };
        }
        const cambiado = marcarActualizado(
          actual,
          { ...actual.valor, ...validado.datos },
          actor,
          reloj,
        );
        if (!cambiado.ok) {
          throw nuevoError(catalogo.DOM_0009, { entidad: "Recurso", id });
        }
        await repos.recursos.actualizar(actor, cambiado.valor, "actualizar");
        return { ok: true };
      });
    },

    marcarEliminadoRecurso(actor, id) {
      return transaccional.ejecutar(async (repos) => {
        const actual = await vigentePorId(
          repos.recursos.buscarPorId,
          "Recurso",
          id,
        );
        await prepararEscritura(
          repos,
          actor,
          actual.valor.servicioId,
          "planificacion",
        );
        const eliminado = marcarEliminado(actual, actor, reloj);
        if (!eliminado.ok) {
          throw nuevoError(catalogo.DOM_0009, { entidad: "Recurso", id });
        }
        await repos.recursos.actualizar(actor, eliminado.valor, "eliminar");
      });
    },
  };
}
