/**
 * Los casos de uso de servicios (F2-04, ADR 0033). Un servicio no entra en el
 * molde de ABM (código generado, estado con historial, sitios, pantalla
 * propia), pero usa sus piezas: los tipos de campo y su validación, las
 * relaciones, los parámetros del listado y la regla de "en uso".
 *
 * - Toda escritura recibe el `Actor` primero, exige un rol que escriba
 *   (`AUT-0009`) y corre entera en una transacción.
 * - El código (`SRV-2026-014`) sale de `Secuencias` en la transacción del
 *   alta: dos altas a la vez no lo repiten, y un alta que falla no lo gasta.
 * - El estado es el último evento del historial (`ciclo.ts`). Un cambio que
 *   la persona no puede pedir, o una baja fuera de «Creado», es `DOM-0011` y
 *   no guarda nada; uno que pide motivo y no lo trae, `DOM-0017`.
 * - Lo que la persona corrige en el formulario vuelve por campo, no se lanza.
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
import {
  generarCodigoLegible,
  identificadorDesde,
} from "../../dominio/compartido/identificador.ts";
import {
  diferenciaEnDias,
  esDiaValido,
  type FechaHora,
  formatearISO,
  parsearISO,
  type Reloj,
  RelojFijo,
} from "../../dominio/compartido/reloj.ts";
import {
  admiteBaja,
  cicloServicio,
  diasPorEtapa,
  ESTADO_INICIAL,
  ESTADOS_SERVICIO,
  type EstadoServicio,
  inicioRealDe,
  PREFIJO_DE_CODIGO,
  transicionesManualesDesde,
} from "../../dominio/servicios/estados.ts";
import {
  recursoDeLinea,
  TIPOS_DE_RECURSO_DE_PLANTILLA,
} from "../../dominio/servicios/recurso-de-plantilla.ts";
import type { GeneradorId } from "../../puertos/generador-id.ts";
import {
  type DatosServicio,
  ORDENES_DE_SERVICIOS,
  type Servicio,
} from "../../puertos/repositorios/servicios.ts";
import type {
  RepositoriosEnTransaccion,
  Transaccional,
} from "../../puertos/repositorios/transaccion.ts";
import type { Rol } from "../../puertos/repositorios/usuarios.ts";
import {
  cuandoDe,
  type ErroresPorCampo,
  elegiblesDe,
  type FiltroListado,
  nombresDeActores,
  type OpcionesPorCampo,
  opcionesDe,
  parametrosDe,
  REGISTROS_POR_PAGINA,
  relacionesRotas,
  TODAS,
  validarEscrito,
} from "../abm/abm.ts";
import {
  type CamposAbm,
  diaConBarras,
  type Escrito,
  MARCADA,
  type OpcionAbm,
  type ValoresAbm,
} from "../abm/definicion.ts";
import { conDefinicion } from "../abm/definiciones.ts";
import { MODALIDADES } from "../abm/tipos-de-servicio.ts";
import { exigirRol } from "../usuarios/reglas.ts";
import {
  cerrarSiEstaCobrado,
  exigirEtapa,
  historialDe,
  pedirCambioDeEstado,
} from "./ciclo.ts";
import {
  botonDeCambio,
  camposDeServicio,
  ETIQUETAS_DE_ESTADO,
  VALIDACION,
} from "./formulario.ts";
import {
  generarVencimientos,
  sincronizarRenovacionDeContrato,
} from "./generacion-de-vencimientos.ts";

export const ROLES_QUE_ESCRIBEN_SERVICIOS: readonly Rol[] = [
  "administrador",
  "operador",
];

const CABECERAS = [
  "Código",
  "Título",
  "Cliente",
  "Tipo",
  "Estado",
  "Responsable",
  "Fecha de pedido",
] as const;

const ETIQUETAS_DE_ORDEN: Readonly<
  Record<(typeof ORDENES_DE_SERVICIOS)[number], string>
> = { fechaPedido: "Fecha de pedido", codigo: "Código" };

const esquemaId = z.uuid();
const esquemaEstado = z.enum(ESTADOS_SERVICIO);
const esquemaNota = z.string().trim().max(500);

type Dependencias = {
  readonly transaccional: Transaccional;
  readonly reloj: Reloj;
  readonly generadorId: GeneradorId;
};

type ResultadoDeServicio =
  | { readonly ok: true; readonly id: string }
  | { readonly ok: false; readonly errores: ErroresPorCampo };

/** El listado, con la forma que dibuja `ListadoAbm`. */
export type ListadoDeServicios = {
  readonly cabeceras: readonly string[];
  readonly ordenes: readonly {
    readonly columna: string;
    readonly etiqueta: string;
  }[];
  /** Con su estado: el listado enlaza al panel de esa etapa (F6-01). */
  readonly registros: readonly {
    readonly valor: { readonly id: string; readonly etapa: EstadoServicio };
  }[];
  readonly celdas: Readonly<Record<string, readonly string[]>>;
  readonly total: number;
  readonly pagina: number;
  readonly paginas: number;
  readonly buscar: string;
  readonly orden: string;
  readonly direccion: "asc" | "desc";
  readonly filtros: readonly FiltroListado[];
};

export type FormularioDeServicio = {
  readonly campos: CamposAbm;
  readonly elegibles: OpcionesPorCampo;
  /** Lo que trae el formulario al abrirse. */
  readonly escrito: Escrito;
};

/** Un cambio de estado, listo para mostrarse. */
export type CambioDeEstado = {
  /** 0 es el alta. */
  readonly posicion: number;
  /** dd/mm/aaaa hh:mm, hora argentina. */
  readonly cuando: string;
  /** Vacío en el alta. */
  readonly de: string;
  readonly a: string;
  readonly quien: string;
  readonly nota: string;
  /** Los días que estuvo en `a`: hasta el cambio siguiente o, el último, hasta hoy. */
  readonly dias: number;
};

export type DetalleDeServicio = {
  readonly id: string;
  readonly clienteId: string;
  readonly codigo: string;
  readonly titulo: string;
  readonly estado: string;
  /** El estado como valor, para decidir qué etapa se dibuja. */
  readonly etapa: EstadoServicio;
  /** Si se factura desde el sistema (R8); no: comprobante interno y sin orden de compra. */
  readonly llevaFactura: boolean;
  /** Los estados por los que pasó, en orden y sin repetir; el actual incluido. */
  readonly recorridas: readonly EstadoServicio[];
  /** Cada dato con su etiqueta, en el orden en que se muestra. */
  readonly datos: readonly (readonly [string, string])[];
  /** Del más nuevo al más viejo. */
  readonly historial: readonly CambioDeEstado[];
  /** A qué estados lo puede pasar la persona desde el actual, con el texto de su botón. */
  readonly transiciones: readonly OpcionAbm[];
  /** Los sitios vigentes de su cliente, con los que abarca marcados. */
  readonly sitios: readonly {
    readonly id: string;
    readonly nombre: string;
    readonly marcado: boolean;
  }[];
  readonly admiteBaja: boolean;
  /** El inicio real, `dd/mm/aaaa`, si ya empezó la ejecución (R6). */
  readonly inicioReal: string | null;
  /** «Día N» de la obra, contando el del inicio como el 1; solo en «En ejecución». */
  readonly diaDeObra: number | null;
  /** El servicio que este renueva (F4-07), si nació de cotizar la renovación de un vencimiento. */
  readonly renueva: { readonly id: string; readonly codigo: string } | null;
};

/** El día N de la obra: el del inicio es el 1. Solo mientras está «En ejecución». */
function diaDeObra(
  estado: EstadoServicio,
  inicioReal: string | null,
  hoy: FechaHora,
): number | null {
  if (estado !== "en_ejecucion" || inicioReal === null) {
    return null;
  }
  const inicio = parsearISO(`${inicioReal}T00:00:00.000`);
  return inicio.ok
    ? Math.max(1, diferenciaEnDias(hoy, inicio.fechaHora) + 1)
    : null;
}

export type CasosUsoServicios = {
  listar(
    parametros: Readonly<Record<string, unknown>>,
  ): Promise<ListadoDeServicios>;
  /** El formulario de alta o, con `id`, el de edición de ese servicio. */
  formulario(id?: string): Promise<FormularioDeServicio>;
  /** El servicio vigente con ese id. `DOM-0009` si no existe o está dado de baja. */
  ver(id: string): Promise<DetalleDeServicio>;
  crear(actor: Actor, escrito: Escrito): Promise<ResultadoDeServicio>;
  guardar(
    actor: Actor,
    id: string,
    escrito: Escrito,
  ): Promise<ResultadoDeServicio>;
  /** La baja lógica: solo de un servicio que sigue «Creado». */
  marcarEliminado(actor: Actor, id: string): Promise<void>;
  /** `inicioReal` (`aaaa-mm-dd`) solo se pide al pasar a «En ejecución». */
  cambiarEstado(
    actor: Actor,
    id: string,
    a: string,
    nota: string,
    inicioReal?: string,
  ): Promise<void>;
  /** Reemplaza los sitios que abarca: todos tienen que ser sitios vigentes de su cliente. */
  guardarSitios(
    actor: Actor,
    id: string,
    sitioIds: readonly string[],
  ): Promise<void>;
};

/** El servicio vigente con ese id; `DOM-0009` si no existe o está dado de baja. */
export async function servicioVigente(
  repos: RepositoriosEnTransaccion,
  id: string,
): Promise<Servicio> {
  const servicio = esquemaId.safeParse(id).success
    ? await repos.servicios.buscarPorId(id)
    : null;
  if (servicio === null || servicio.eliminadoEn !== undefined) {
    throw nuevoError(catalogo.DOM_0009, { entidad: "Servicio", id });
  }
  return servicio;
}

/**
 * El servicio vigente, con su fila tomada hasta el fin de la transacción
 * (`RepositorioServicios.bloquear`): se vuelve a mirar ya con el bloqueo, porque
 * otra transacción pudo darlo de baja mientras esta esperaba.
 */
export async function servicioVigenteBloqueado(
  repos: RepositoriosEnTransaccion,
  id: string,
): Promise<Servicio> {
  await servicioVigente(repos, id);
  await repos.servicios.bloquear(id);
  return servicioVigente(repos, id);
}

/** Los usuarios activos, por email, y el que ya era responsable aunque ya no lo esté. */
async function responsables(
  repos: RepositoriosEnTransaccion,
  previo: string | undefined,
): Promise<readonly OpcionAbm[]> {
  return (await repos.usuarios.listar())
    .filter(
      ({ valor, eliminadoEn }) =>
        (valor.estado === "activo" && eliminadoEn === undefined) ||
        valor.id === previo,
    )
    .map(({ valor }) => ({ valor: valor.id, etiqueta: valor.email }));
}

type Leido =
  | {
      readonly ok: true;
      readonly datos: Omit<
        DatosServicio,
        "codigo" | "modalidadFacturacion" | "fechaInicioReal"
      >;
    }
  | { readonly ok: false; readonly errores: ErroresPorCampo };

/** Lo escrito, validado contra el formulario y contra la base. `actual`: el servicio que se edita. */
async function leer(
  repos: RepositoriosEnTransaccion,
  escrito: Escrito,
  actual: Servicio | null,
): Promise<Leido> {
  const campos = camposDeServicio(
    await responsables(repos, actual?.valor.responsableId),
    actual !== null,
  );
  const validado = validarEscrito(campos, VALIDACION, escrito);
  if (!validado.ok) {
    return validado;
  }
  const errores = await relacionesRotas(
    repos,
    campos,
    validado.datos,
    actual?.valor ?? {},
  );
  return Object.keys(errores).length > 0 ? { ok: false, errores } : validado;
}

function etiquetaDe(opciones: readonly OpcionAbm[], valor: string): string {
  return opciones.find((opcion) => opcion.valor === valor)?.etiqueta ?? valor;
}

/**
 * Crea como recursos del servicio los de las líneas de una plantilla de
 * recursos (`tipo | descripción | cantidad`), sin fechas. Los usa aplicar la
 * plantilla a mano y el alta del servicio, dentro de la transacción de quien llama.
 */
export async function agregarRecursosDeLineas(
  actor: Actor,
  repos: RepositoriosEnTransaccion,
  reloj: Reloj,
  generadorId: GeneradorId,
  servicioId: string,
  lineas: readonly string[],
): Promise<void> {
  for (const linea of lineas) {
    const recurso = recursoDeLinea(linea);
    // Una línea de camión (de antes de R11) se ignora: los camiones son del cliente.
    if (
      recurso === null ||
      !(TIPOS_DE_RECURSO_DE_PLANTILLA as readonly string[]).includes(
        recurso.tipo,
      )
    ) {
      continue;
    }
    await repos.recursos.crear(
      actor,
      crearAuditable(
        {
          servicioId,
          id: identificadorDesde<string>(generadorId.generar()),
          tipo: recurso.tipo,
          camionId: null,
          descripcion: recurso.descripcion,
          cantidad: recurso.cantidad,
          desde: null,
          hasta: null,
        },
        actor,
        reloj,
      ),
    );
  }
}

/** Un servicio nuevo nace con los recursos de las plantillas propias de su tipo (las genéricas no). */
async function copiarRecursosDelTipo(
  actor: Actor,
  repos: RepositoriosEnTransaccion,
  reloj: Reloj,
  generadorId: GeneradorId,
  servicioId: string,
  tipoServicioId: string,
): Promise<void> {
  const { registros } = await repos.abm("PlantillaRecursos").listar({
    buscaEn: [],
    filtros: [],
    marcadas: [],
    periodo: null,
    orden: "nombre",
    direccion: "asc",
    saltear: 0,
    cantidad: TODAS,
  });
  for (const { valor } of registros) {
    if (valor.tipoServicioId === tipoServicioId) {
      await agregarRecursosDeLineas(
        actor,
        repos,
        reloj,
        generadorId,
        servicioId,
        valor.recursos,
      );
    }
  }
}

/**
 * El alta de un servicio dentro de la transacción de quien llama: la del
 * formulario y la de la renovación de un vencimiento (F4-07) son esta misma.
 */
export async function altaDeServicio(
  actor: Actor,
  repos: RepositoriosEnTransaccion,
  reloj: Reloj,
  generadorId: GeneradorId,
  escrito: Escrito,
): Promise<ResultadoDeServicio> {
  await exigirRol(
    repos.usuarios,
    actor,
    ROLES_QUE_ESCRIBEN_SERVICIOS,
    catalogo.AUT_0009,
  );
  const leido = await leer(repos, escrito, null);
  if (!leido.ok) {
    return leido;
  }
  // Una sola lectura del reloj: el año de la secuencia es el del código, y el alta y su evento son el mismo instante.
  const ahora = reloj.ahora();
  const enEsteInstante = RelojFijo(ahora);
  const codigo = generarCodigoLegible(enEsteInstante, {
    prefijo: PREFIJO_DE_CODIGO,
    secuencia: await repos.secuencias.siguiente(PREFIJO_DE_CODIGO, ahora.anio),
  });
  if (!codigo.ok) {
    throw nuevoError(catalogo.DOM_0006, { motivo: codigo.mensaje });
  }
  const id = identificadorDesde<string>(generadorId.generar());
  await repos.servicios.crear(
    actor,
    crearAuditable(
      {
        ...leido.datos,
        // Se elige en «Adjudicado» (F3-03).
        modalidadFacturacion: null,
        fechaInicioReal: null,
        codigo: codigo.codigo,
        id,
      },
      actor,
      enEsteInstante,
    ),
  );
  await copiarRecursosDelTipo(
    actor,
    repos,
    enEsteInstante,
    generadorId,
    id,
    leido.datos.tipoServicioId,
  );
  const [alta] = cicloServicio.crear(ESTADO_INICIAL, {
    en: ahora,
    actor,
    origen: null,
  }).eventos;
  await repos.servicios.agregarEvento(actor, id, {
    ...alta,
    posicion: 0,
  });
  await sincronizarRenovacionDeContrato(
    actor,
    repos,
    reloj,
    generadorId,
    id,
    leido.datos.vigenciaHasta,
  );
  return { ok: true, id };
}

export function crearCasosUsoServicios({
  transaccional,
  reloj,
  generadorId,
}: Dependencias): CasosUsoServicios {
  return {
    listar(parametros) {
      const { buscar, orden, direccion, pagina } = parametrosDe(
        { orden: ORDENES_DE_SERVICIOS, direccionInicial: "desc" },
        parametros,
      );
      const estado = esquemaEstado.safeParse(parametros.estado).data ?? null;
      const clienteId = esquemaId.safeParse(parametros.clienteId).data ?? null;
      return transaccional.ejecutar(async (repos) => {
        const { filas, total } = await repos.servicios.listar({
          buscar,
          estado,
          clienteId,
          orden,
          direccion,
          saltear: (pagina - 1) * REGISTROS_POR_PAGINA,
          cantidad: REGISTROS_POR_PAGINA,
        });
        return {
          cabeceras: CABECERAS,
          ordenes: ORDENES_DE_SERVICIOS.map((columna) => ({
            columna,
            etiqueta: ETIQUETAS_DE_ORDEN[columna],
          })),
          registros: filas.map(({ id, estado }) => ({
            valor: { id, etapa: estado },
          })),
          celdas: Object.fromEntries(
            filas.map((fila) => [
              fila.id,
              [
                fila.codigo,
                fila.titulo,
                fila.cliente,
                fila.tipo,
                ETIQUETAS_DE_ESTADO[fila.estado],
                fila.responsable,
                diaConBarras(fila.fechaPedido),
              ],
            ]),
          ),
          total,
          pagina,
          paginas: Math.max(1, Math.ceil(total / REGISTROS_POR_PAGINA)),
          buscar,
          orden,
          direccion,
          filtros: [
            {
              columna: "estado",
              etiqueta: "Estado",
              opciones: ESTADOS_SERVICIO.map((valor) => ({
                valor,
                texto: ETIQUETAS_DE_ESTADO[valor],
              })),
              elegido: estado ?? "",
            },
            {
              columna: "clienteId",
              etiqueta: "Cliente",
              opciones: await conDefinicion("Cliente", (clientes) =>
                opcionesDe(repos, clientes, "razonSocial"),
              ),
              elegido: clienteId ?? "",
            },
          ],
        };
      });
    },

    formulario(id) {
      return transaccional.ejecutar(async (repos) => {
        const actual =
          id === undefined ? null : await servicioVigente(repos, id);
        const guardado: ValoresAbm = actual?.valor ?? {
          modalidad: "puntual",
          llevaFactura: true,
        };
        const campos = camposDeServicio(
          await responsables(repos, actual?.valor.responsableId),
          actual !== null,
        );
        return {
          campos,
          elegibles: await elegiblesDe(repos, campos, guardado),
          escrito: Object.fromEntries(
            campos.flatMap(([nombre]) => {
              const valor = guardado[nombre];
              if (typeof valor === "boolean") {
                return valor ? [[nombre, MARCADA]] : [];
              }
              return typeof valor === "string" ? [[nombre, valor]] : [];
            }),
          ),
        };
      });
    },

    ver(id) {
      return transaccional.ejecutar(async (repos) => {
        const { valor } = await servicioVigente(repos, id);
        const historial = await historialDe(repos, id);
        const estado = cicloServicio.estadoActual(historial);
        const dias = diasPorEtapa(historial, reloj.ahora());
        const inicioReal = inicioRealDe(valor.fechaInicioReal, historial);
        const quien = await nombresDeActores(repos);
        const [cliente] = await repos
          .abm("Cliente")
          .buscarPorIds([valor.clienteId]);
        const [tipo] = await repos
          .abm("TipoServicio")
          .buscarPorIds([valor.tipoServicioId]);
        const { registros: sitios } = await repos.abm("Sitio").listar({
          buscaEn: [],
          filtros: [{ columna: "clienteId", igual: valor.clienteId }],
          marcadas: [],
          periodo: null,
          orden: "nombre",
          direccion: "asc",
          saltear: 0,
          cantidad: TODAS,
        });
        const marcados = new Set(await repos.servicios.sitiosDe(id));
        const vencimiento = await repos.vencimientos.queRenovoCon(id);
        const original =
          vencimiento === null
            ? null
            : await repos.servicios.buscarPorId(vencimiento.valor.servicioId);
        return {
          id: valor.id,
          clienteId: valor.clienteId,
          codigo: valor.codigo,
          titulo: valor.titulo,
          estado: ETIQUETAS_DE_ESTADO[estado],
          etapa: estado,
          llevaFactura: valor.llevaFactura,
          recorridas: [...new Set(historial.eventos.map(({ a }) => a))],
          datos: [
            ["Cliente", cliente?.valor.razonSocial ?? ""],
            ["Tipo de servicio", tipo?.valor.nombre ?? ""],
            ["Contratación", etiquetaDe(MODALIDADES, valor.modalidad)],
            [
              "Responsable",
              quien({
                tipo: "persona",
                usuarioId: identificadorDesde<"Usuario">(valor.responsableId),
              }),
            ],
            ["Fecha de pedido", diaConBarras(valor.fechaPedido)],
            ...(valor.vigenciaDesde === null || valor.vigenciaHasta === null
              ? []
              : [
                  [
                    "Vigencia",
                    `${diaConBarras(valor.vigenciaDesde)} a ${diaConBarras(valor.vigenciaHasta)}`,
                  ] as const,
                ]),
            ...(valor.fechaInicioEstimada === null
              ? []
              : [
                  [
                    "Fecha estimada de inicio",
                    diaConBarras(valor.fechaInicioEstimada),
                  ] as const,
                ]),
            ...(valor.observaciones === null
              ? []
              : [["Observaciones", valor.observaciones] as const]),
          ],
          historial: historial.eventos
            .map(({ de, a, en, actor, origen }, posicion) => ({
              posicion,
              cuando: cuandoDe(en),
              de: de === null ? "" : ETIQUETAS_DE_ESTADO[de],
              a: ETIQUETAS_DE_ESTADO[a],
              quien: quien(actor),
              nota: origen ?? "",
              dias: dias[posicion] ?? 0,
            }))
            .reverse(),
          transiciones: transicionesManualesDesde(
            estado,
            valor.llevaFactura,
          ).map((destino) => ({
            valor: destino,
            etiqueta: botonDeCambio(destino),
          })),
          sitios: sitios.map(({ valor: sitio }) => ({
            id: sitio.id,
            nombre: sitio.nombre,
            marcado: marcados.has(sitio.id),
          })),
          admiteBaja: admiteBaja(estado),
          inicioReal: inicioReal === null ? null : diaConBarras(inicioReal),
          diaDeObra: diaDeObra(estado, inicioReal, reloj.ahora()),
          renueva:
            original === null
              ? null
              : { id: original.valor.id, codigo: original.valor.codigo },
        };
      });
    },

    crear(actor, escrito) {
      return transaccional.ejecutar((repos) =>
        altaDeServicio(actor, repos, reloj, generadorId, escrito),
      );
    },

    guardar(actor, id, escrito) {
      return transaccional.ejecutar(async (repos) => {
        await exigirRol(
          repos.usuarios,
          actor,
          ROLES_QUE_ESCRIBEN_SERVICIOS,
          catalogo.AUT_0009,
        );
        const actual = await servicioVigenteBloqueado(repos, id);
        const leido = await leer(repos, escrito, actual);
        if (!leido.ok) {
          return leido;
        }
        // El responsable y la fecha estimada de inicio se planifican en «Adjudicado» y en «En ejecución».
        if (
          leido.datos.responsableId !== actual.valor.responsableId ||
          leido.datos.fechaInicioEstimada !== actual.valor.fechaInicioEstimada
        ) {
          await exigirEtapa(repos, id, "planificacion");
        }
        if (leido.datos.llevaFactura !== actual.valor.llevaFactura) {
          await exigirEtapa(repos, id, "llevaFactura");
        }
        const nuevo = { ...actual.valor, ...leido.datos };
        const guardado: ValoresAbm = actual.valor;
        if (
          Object.entries(nuevo).every(
            ([campo, valor]) => guardado[campo] === valor,
          )
        ) {
          return { ok: true, id };
        }
        if (
          nuevo.clienteId !== actual.valor.clienteId &&
          (await repos.servicios.sitiosDe(id)).length > 0
        ) {
          return {
            ok: false,
            errores: {
              clienteId:
                "Este servicio abarca sitios de su cliente: desmarcalos antes de cambiarlo.",
            },
          };
        }
        const cambiado = marcarActualizado(actual, nuevo, actor, reloj);
        if (!cambiado.ok) {
          throw nuevoError(catalogo.DOM_0009, { entidad: "Servicio", id });
        }
        await repos.servicios.actualizar(actor, cambiado.valor, "actualizar");
        if (nuevo.vigenciaHasta !== actual.valor.vigenciaHasta) {
          await sincronizarRenovacionDeContrato(
            actor,
            repos,
            reloj,
            generadorId,
            id,
            nuevo.vigenciaHasta,
          );
        }
        return { ok: true, id };
      });
    },

    marcarEliminado(actor, id) {
      return transaccional.ejecutar(async (repos) => {
        await exigirRol(
          repos.usuarios,
          actor,
          ROLES_QUE_ESCRIBEN_SERVICIOS,
          catalogo.AUT_0009,
        );
        const actual = await servicioVigenteBloqueado(repos, id);
        const estado = cicloServicio.estadoActual(await historialDe(repos, id));
        if (!admiteBaja(estado)) {
          throw nuevoError(catalogo.DOM_0011, { id, estado });
        }
        if (
          (await repos.ordenesCompra.listarDe(id)).length > 0 ||
          (await repos.facturas.listarDe(id)).length > 0 ||
          (await repos.abm("Egreso").hayVigenteCon("servicioId", id))
        ) {
          throw nuevoError(catalogo.DOM_0010, { entidad: "Servicio", id });
        }
        const eliminado = marcarEliminado(actual, actor, reloj);
        if (!eliminado.ok) {
          throw nuevoError(catalogo.DOM_0009, { entidad: "Servicio", id });
        }
        await repos.servicios.actualizar(actor, eliminado.valor, "eliminar");
      });
    },

    cambiarEstado(actor, id, a, nota, inicioReal = "") {
      return transaccional.ejecutar(async (repos) => {
        await exigirRol(
          repos.usuarios,
          actor,
          ROLES_QUE_ESCRIBEN_SERVICIOS,
          catalogo.AUT_0009,
        );
        const servicio = await servicioVigenteBloqueado(repos, id);
        const destino = esquemaEstado.safeParse(a);
        const leida = esquemaNota.safeParse(nota);
        if (!destino.success || !leida.success) {
          throw nuevoError(catalogo.DOM_0011, { id, a });
        }
        await pedirCambioDeEstado(
          actor,
          repos,
          reloj,
          id,
          destino.data,
          leida.data === "" ? null : leida.data,
          servicio.valor.llevaFactura,
        );
        // Sin escribir nada: el error deshace el evento que recién agregó el cambio.
        if (
          destino.data === "en_ejecucion" &&
          servicio.valor.modalidadFacturacion === null
        ) {
          throw nuevoError(catalogo.DOM_0038, { id });
        }
        if (destino.data === "en_ejecucion") {
          // De hoy hacia atrás: ISO de día contra ISO de día se compara como texto.
          if (
            !esDiaValido(inicioReal) ||
            inicioReal > formatearISO(reloj.ahora()).slice(0, 10)
          ) {
            throw nuevoError(catalogo.DOM_0047, { id, inicioReal });
          }
          const conInicio = marcarActualizado(
            servicio,
            { ...servicio.valor, fechaInicioReal: inicioReal },
            actor,
            reloj,
          );
          if (!conInicio.ok) {
            throw nuevoError(catalogo.DOM_0009, { entidad: "Servicio", id });
          }
          await repos.servicios.actualizar(
            actor,
            conInicio.valor,
            "actualizar",
          );
        }
        if (destino.data === "finalizado") {
          await generarVencimientos(actor, repos, reloj, generadorId, servicio);
          await cerrarSiEstaCobrado(actor, repos, reloj, id);
        }
      });
    },

    guardarSitios(actor, id, sitioIds) {
      return transaccional.ejecutar(async (repos) => {
        await exigirRol(
          repos.usuarios,
          actor,
          ROLES_QUE_ESCRIBEN_SERVICIOS,
          catalogo.AUT_0009,
        );
        const { valor } = await servicioVigente(repos, id);
        const pedidos = [...new Set(sitioIds)].sort();
        const sitios = pedidos.every(
          (sitioId) => esquemaId.safeParse(sitioId).success,
        )
          ? await repos.abm("Sitio").buscarPorIds(pedidos)
          : [];
        const deSuCliente = sitios.filter(
          (sitio) =>
            sitio.eliminadoEn === undefined &&
            sitio.valor.clienteId === valor.clienteId,
        );
        if (deSuCliente.length !== pedidos.length) {
          throw nuevoError(catalogo.DOM_0009, { entidad: "Sitio", id });
        }
        const actuales = await repos.servicios.sitiosDe(id);
        if ([...actuales].sort().join() !== pedidos.join()) {
          await repos.servicios.guardarSitios(
            actor,
            id,
            pedidos,
            reloj.ahora(),
          );
        }
      });
    },
  };
}
