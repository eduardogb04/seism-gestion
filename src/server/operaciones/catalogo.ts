/**
 * Operaciones de los catálogos del molde ABM (clientes, proveedores, camiones,
 * tipos de servicio...) y las de sus pantallas propias (grupos, inspecciones
 * de un camión). Las del molde se generan con un bucle sobre `DEFINICIONES`:
 * son código, no datos. Las reglas siguen en los casos de uso (`abm.ts`).
 */

import { z } from "zod";
import {
  cabecerasDe,
  camposDe,
  type DefinicionAbm,
  escritoDe,
  type ValoresAbm,
} from "../../casos-uso/abm/definicion.ts";
import {
  conDefinicion,
  DEFINICIONES,
} from "../../casos-uso/abm/definiciones.ts";
import { sinArchivoDelComprobante } from "../../casos-uso/abm/egresos.ts";
import { CAMPOS_DE_INSPECCION } from "../../casos-uso/camiones/inspecciones.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import type { EntidadAbm } from "../../puertos/repositorios/abm.ts";
import {
  aceptado,
  exigirAdministrador,
  jsonPlano,
  PARAMETROS_DE_PERIODO,
  sinAusentes,
} from "./ayudas.ts";
import { entradaDeCampos, escritoDeCampos } from "./campos.ts";
import { escritoDeLineas, LINEA } from "./egresos.ts";
import { definirOperacion, type Operacion } from "./operacion.ts";

/** El módulo (prefijo del nombre) de cada entidad del molde. */
export const MODULO_DE_ENTIDAD: Readonly<Record<EntidadAbm, string>> = {
  Grupo: "grupos",
  Cliente: "clientes",
  Proveedor: "proveedores",
  Sitio: "sitios",
  Camion: "camiones",
  TipoServicio: "tipos_de_servicio",
  CentroCosto: "centros_de_costo",
  Cuenta: "cuentas",
  Egreso: "egresos",
  GastoRecurrente: "gastos_recurrentes",
  Personal: "personal",
  PlantillaHitos: "plantillas_de_hitos",
  PlantillaRecursos: "plantillas_de_recursos",
};

/** Las pantallas que solo ve un administrador (la página lo exige de nuevo). */
const SOLO_ADMINISTRADOR: ReadonlySet<EntidadAbm> = new Set(["Personal"]);

const ID = z.string().max(64);

/** Las tres operaciones de escritura de una entidad, por si la acción de pantalla las necesita por nombre. */
export type EscriturasDeEntidad = {
  readonly crear: Operacion;
  readonly editar: Operacion;
  readonly darDeBaja: Operacion;
};

const ESCRITURAS = new Map<string, EscriturasDeEntidad>();

export const AVISO_SIN_ARCHIVO =
  "Quedó sin el archivo del comprobante: pedíselo a la persona y adjuntalo con egresos.editar.";

/**
 * Lo que vuelve de un alta o una edición: el id y, si es un egreso con
 * comprobante fiscal que quedó sin su archivo, el aviso (no es un error).
 */
function respuestaDeEscritura(valor: ValoresAbm): {
  id: string;
  avisos?: string[];
} {
  const { id, tipoComprobante, comprobanteId } = valor;
  const sinArchivo =
    comprobanteId === null &&
    sinArchivoDelComprobante({
      tipoComprobante:
        typeof tipoComprobante === "string" ? tipoComprobante : null,
      comprobanteId,
    });
  return sinArchivo
    ? { id: String(id), avisos: [AVISO_SIN_ARCHIVO] }
    : { id: String(id) };
}

function operacionesDe<E extends EntidadAbm>(
  definicion: DefinicionAbm<E>,
): readonly Operacion[] {
  const modulo = MODULO_DE_ENTIDAD[definicion.entidad];
  const campos = camposDe(definicion);
  const conArchivo = campos.some(([, campo]) => campo.tipo === "archivo");
  const soloAdministrador = SOLO_ADMINISTRADOR.has(definicion.entidad);
  const { plural } = definicion;
  const lectura = (llamador: Parameters<typeof exigirAdministrador>[0]) => {
    if (soloAdministrador) {
      exigirAdministrador(llamador);
    }
  };

  // El alta de un egreso puede traer el desglose fiscal (las líneas), como el formulario de la pantalla.
  const esEgreso = definicion.entidad === "Egreso";
  const crear = definirOperacion({
    nombre: `${modulo}.crear`,
    descripcion: esEgreso
      ? "Da de alta un egreso. Los campos obligatorios y sus reglas son los del formulario de la pantalla. Puede traer el detalle fiscal (tipoComprobante, puntoVenta, numeroComprobanteFiscal, periodoFiscal aaaa-mm y lineas del desglose, con las mismas reglas que egresos.guardar_detalle_fiscal); si trae líneas, tienen que cerrar con el importe o no se crea. Devuelve el id del egreso creado y, si es un comprobante fiscal sin su archivo, avisos."
      : `Da de alta un registro de ${plural}. Los campos obligatorios y sus reglas son los del formulario de la pantalla. Devuelve el id del registro creado.`,
    tipo: "escritura",
    usaIa: false,
    entrada: entradaDeCampos(campos, {
      ...(esEgreso
        ? {
            /** En el orden del formulario; una fila vacía conserva el lugar de las que siguen. */
            lineas: z.array(LINEA).max(100).optional(),
          }
        : {}),
    }),
    adjunto: conArchivo ? "opcional" : "no",
    async ejecutar({ actor }, entrada, archivo) {
      const { registro } = aceptado(
        await armado().abm.crear(
          actor,
          definicion,
          {
            ...escritoDeCampos(campos, entrada),
            ...(esEgreso
              ? escritoDeLineas(z.array(LINEA).optional().parse(entrada.lineas))
              : {}),
          },
          archivo,
        ),
      );
      return respuestaDeEscritura(registro.valor);
    },
  });

  const editar = definirOperacion({
    nombre: `${modulo}.editar`,
    descripcion: `Cambia un registro de ${plural} por su id. Se envían todos los campos, como en el formulario de edición de la pantalla. Devuelve el id.`,
    tipo: "escritura",
    usaIa: false,
    entrada: entradaDeCampos(campos, { id: ID }),
    adjunto: conArchivo ? "opcional" : "no",
    async ejecutar({ actor }, entrada, archivo) {
      const { registro } = aceptado(
        await armado().abm.guardar(
          actor,
          definicion,
          ID.parse(entrada.id),
          escritoDeCampos(campos, entrada),
          archivo,
        ),
      );
      return respuestaDeEscritura(registro.valor);
    },
  });

  const darDeBaja = definirOperacion({
    nombre: `${modulo}.dar_de_baja`,
    descripcion: `Da de baja un registro de ${plural} por su id (baja lógica). No se puede si otro registro lo usa. Pedir confirmación antes.`,
    tipo: "destructiva",
    usaIa: false,
    entrada: z.object({ id: ID }).strict(),
    async ejecutar({ actor }, { id }) {
      await armado().abm.marcarEliminado(actor, definicion, id);
      return { ok: true as const };
    },
  });

  ESCRITURAS.set(definicion.entidad, { crear, editar, darDeBaja });

  const filtros = (definicion.filtros ?? []).flatMap((columna) =>
    definicion.campos[columna].tipo === "relacion" ? [String(columna)] : [],
  );
  const listar = definirOperacion({
    nombre: `${modulo}.listar`,
    descripcion: `Lista los registros de ${plural}, con búsqueda, orden, página y los filtros de la pantalla. Devuelve las columnas del listado, el total y las filas con su id.`,
    tipo: "lectura",
    usaIa: false,
    entrada: z
      .object({
        buscar: z.string().max(100).optional(),
        orden: z.string().max(40).optional(),
        direccion: z.enum(["asc", "desc"]).optional(),
        pagina: z
          .union([z.number().int().min(1), z.string().max(10)])
          .optional(),
        ...PARAMETROS_DE_PERIODO,
        ...Object.fromEntries(filtros.map((f) => [f, ID.optional()])),
      })
      .strict(),
    async ejecutar(llamador, entrada) {
      lectura(llamador);
      const listado = await armado().abm.listar(
        definicion,
        sinAusentes(entrada),
      );
      return {
        cabeceras: cabecerasDe(definicion),
        total: listado.total,
        pagina: listado.pagina,
        paginas: listado.paginas,
        periodo: jsonPlano(listado.periodo),
        filas: listado.registros.map(({ valor }) => ({
          id: String(valor.id),
          celdas: listado.celdas[valor.id] ?? [],
        })),
      };
    },
  });

  const ver = definirOperacion({
    nombre: `${modulo}.ver`,
    descripcion: `Muestra un registro de ${plural} por su id, con los valores de los campos como los muestra el formulario de edición.`,
    tipo: "lectura",
    usaIa: false,
    entrada: z.object({ id: ID }).strict(),
    async ejecutar(llamador, { id }) {
      lectura(llamador);
      const { valor } = await armado().abm.obtener(definicion, id);
      return { id: String(valor.id), campos: escritoDe(definicion, valor) };
    },
  });

  // Egresos tiene su propio listado, con lo que muestra la página (egresos.ts).
  return definicion.entidad === "Egreso"
    ? [crear, editar, darDeBaja, ver]
    : [crear, editar, darDeBaja, listar, ver];
}

const DEL_MOLDE: readonly Operacion[] = Object.keys(DEFINICIONES).flatMap(
  (entidad) =>
    conDefinicion(entidad, (definicion) => operacionesDe(definicion)),
);

/** Las operaciones de escritura de una entidad del molde por su nombre (`Proveedor`); `undefined` si no es una. */
export function escriturasDe(entidad: string): EscriturasDeEntidad | undefined {
  return ESCRITURAS.get(entidad);
}

export const agregarClienteAlGrupo = definirOperacion({
  nombre: "grupos.agregar_cliente",
  descripcion:
    "Agrega un cliente a un grupo económico. Si el cliente ya está en otro grupo no lo mueve: devuelve agregado en falso y el nombre del grupo actual; para moverlo, usar grupos.mover_cliente después de confirmar.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({ grupoId: ID, clienteId: ID }).strict(),
  async ejecutar({ actor }, { grupoId, clienteId }) {
    const resultado = await armado().clientesDeGrupo.agregarClienteAGrupo(
      actor,
      grupoId,
      clienteId,
      false,
    );
    return resultado.ok
      ? { agregado: true as const }
      : { agregado: false as const, grupoActual: resultado.grupoActual };
  },
});

export const moverClienteAlGrupo = definirOperacion({
  nombre: "grupos.mover_cliente",
  descripcion:
    "Mueve un cliente al grupo indicado, aunque ya esté en otro. Usar después de que la persona confirmó el movimiento.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({ grupoId: ID, clienteId: ID }).strict(),
  async ejecutar({ actor }, { grupoId, clienteId }) {
    await armado().clientesDeGrupo.agregarClienteAGrupo(
      actor,
      grupoId,
      clienteId,
      true,
    );
    return { ok: true as const };
  },
});

export const sacarClienteDelGrupo = definirOperacion({
  nombre: "grupos.sacar_cliente",
  descripcion:
    "Saca a un cliente de un grupo económico. Pedir confirmación antes.",
  tipo: "destructiva",
  usaIa: false,
  entrada: z.object({ grupoId: ID, clienteId: ID }).strict(),
  async ejecutar({ actor }, { grupoId, clienteId }) {
    await armado().clientesDeGrupo.sacarClienteDeGrupo(
      actor,
      grupoId,
      clienteId,
    );
    return { ok: true as const };
  },
});

export const verClientesDelGrupo = definirOperacion({
  nombre: "grupos.ver_clientes",
  descripcion:
    "Muestra un grupo económico con sus clientes y los clientes que se le pueden agregar (con el grupo que tienen hoy).",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object({ grupoId: ID }).strict(),
  async ejecutar(_llamador, { grupoId }) {
    return jsonPlano(await armado().clientesDeGrupo.pantalla(grupoId));
  },
});

export const editarInspeccion = definirOperacion({
  nombre: "camiones.editar_inspeccion",
  descripcion:
    "Corrige la fecha, el resultado (aprobado u observado) y las observaciones de una inspección de un camión, por el id de la inspección.",
  tipo: "escritura",
  usaIa: false,
  entrada: entradaDeCampos(CAMPOS_DE_INSPECCION, { id: ID }),
  async ejecutar({ actor }, entrada) {
    aceptado(
      await armado().inspecciones.guardar(
        actor,
        ID.parse(entrada.id),
        escritoDeCampos(CAMPOS_DE_INSPECCION, entrada),
      ),
    );
    return { ok: true as const };
  },
});

export const cotizarRenovacionDeCamion = definirOperacion({
  nombre: "camiones.cotizar_renovacion",
  descripcion:
    "Crea un servicio en estado Creado para renovar las inspecciones por vencer o vencidas de un camión (las cuatro si no hay ninguna). Devuelve el id del servicio creado.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({ camionId: ID }).strict(),
  async ejecutar({ actor }, { camionId }) {
    const { servicioId } = await armado().inspecciones.cotizarRenovacion(
      actor,
      camionId,
    );
    return { servicioId: String(servicioId) };
  },
});

export const verFichaDeCamion = definirOperacion({
  nombre: "camiones.ver_ficha",
  descripcion:
    "Muestra la ficha de un camión con sus inspecciones y el estado de cada reloj de vencimiento.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object({ camionId: ID }).strict(),
  async ejecutar(_llamador, { camionId }) {
    return jsonPlano(await armado().inspecciones.ficha(camionId));
  },
});

export const OPERACIONES_DE_CATALOGO: readonly Operacion[] = [
  ...DEL_MOLDE,
  agregarClienteAlGrupo,
  moverClienteAlGrupo,
  sacarClienteDelGrupo,
  verClientesDelGrupo,
  editarInspeccion,
  cotizarRenovacionDeCamion,
  verFichaDeCamion,
];
