/**
 * Operaciones del calendario y sus recordatorios. El esquema solo tipa y
 * limita largos: las reglas (fechas, horas, números, vínculos) las sigue
 * decidiendo el caso de uso. Acepta el JSON tipado y los textos del formulario
 * (`""` = ausente, números como texto).
 */

import { z } from "zod";
import {
  REPETICIONES,
  TIPOS_DE_RECORDATORIO,
} from "../../dominio/calendario/recordatorios.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import {
  cortarEnlace,
  estadoDeSuscripcion,
  generarEnlace,
} from "../calendario-suscripcion.ts";
import {
  definirOperacion,
  type Llamador,
  type Operacion,
  RechazoPorCampos,
} from "./operacion.ts";

const quienDe = ({ actor, rol }: Llamador) => ({ id: actor.usuarioId, rol });

const texto = (maximo: number) =>
  z.string().max(maximo, `No puede pasar de ${maximo} caracteres.`);
/** Un número entero como número o como texto del formulario; lo lee el caso de uso. */
const entero = z.union([z.number().int(), z.string().max(20)]);
const OPCION = "Elegí una de las opciones de la lista.";

const CAMPOS_DEL_RECORDATORIO = {
  titulo: texto(120),
  tipo: z.enum(TIPOS_DE_RECORDATORIO, OPCION),
  /** `aaaa-mm-dd`. */
  fecha: z.string().max(10),
  /** `hh:mm`. */
  hora: z.string().max(5).optional(),
  duracionMinutos: entero.optional(),
  lugar: texto(200).optional(),
  descripcion: texto(2000).optional(),
  repeticion: z.enum(REPETICIONES, OPCION),
  /** `aaaa-mm-dd`. */
  repetirHasta: z.string().max(10).optional(),
  avisoDias: entero.optional(),
  visibilidad: z.enum(["todos", "yo"], OPCION).optional(),
  clienteId: z.string().max(64).optional(),
  servicioId: z.string().max(64).optional(),
};

const ID = z.uuid();

/**
 * Lo que la pantalla manda siempre aunque nadie lo toque: sin esto, una
 * llamada sin pantalla (asistente o MCP) que omite estos opcionales se rechaza.
 */
const POR_DEFECTO_COMO_EN_PANTALLA: Readonly<Record<string, string>> = {
  avisoDias: "1",
  visibilidad: "todos",
};

/** El `Escrito` que espera el caso de uso: todo texto, lo ausente fuera. */
function escritoDe(campos: Record<string, unknown>): Record<string, string> {
  const escrito: Record<string, string> = { ...POR_DEFECTO_COMO_EN_PANTALLA };
  for (const clave of Object.keys(CAMPOS_DEL_RECORDATORIO)) {
    const valor = campos[clave];
    if (valor !== undefined && valor !== null) {
      escrito[clave] = String(valor);
    }
  }
  return escrito;
}

function aceptado(
  resultado:
    | { readonly ok: true; readonly id: string }
    | {
        readonly ok: false;
        readonly errores: Readonly<Record<string, string>>;
      },
): { id: string } {
  if (!resultado.ok) {
    throw new RechazoPorCampos(resultado.errores);
  }
  return { id: resultado.id };
}

export const verCalendario = definirOperacion({
  nombre: "calendario.mes",
  descripcion:
    "Muestra lo que vence o empieza en un mes (vencimientos, facturas, egresos, cotizaciones, recordatorios...). Sin mes, el actual; sin tipos, todos.",
  tipo: "lectura",
  usaIa: false,
  entrada: z
    .object({
      mes: z
        .string()
        .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Usá el formato aaaa-mm.")
        .optional(),
      tipos: z.array(z.string().max(30)).max(20).optional(),
    })
    .strict(),
  async ejecutar(llamador, { mes, tipos }) {
    const calendario = await armado().calendario.mes(
      { mes, tipo: tipos },
      quienDe(llamador),
    );
    return JSON.parse(JSON.stringify(calendario)) as unknown;
  },
});

export const verRecordatorio = definirOperacion({
  nombre: "calendario.ver_recordatorio",
  descripcion:
    "Muestra un recordatorio o reunión del calendario por su id, si la persona puede verlo.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object({ id: ID }).strict(),
  async ejecutar(llamador, { id }) {
    const {
      escrito: _escrito,
      paraExportar: _exportar,
      ...visto
    } = await armado().recordatorios.ver(quienDe(llamador), id);
    return visto;
  },
});

export const crearRecordatorio = definirOperacion({
  nombre: "calendario.crear_recordatorio",
  descripcion:
    "Crea un recordatorio o reunión propio en el calendario: título, tipo, fecha, y opcionalmente hora, duración, lugar, repetición, aviso y vínculo a un cliente o servicio.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object(CAMPOS_DEL_RECORDATORIO).strict(),
  async ejecutar({ actor }, campos) {
    return aceptado(
      await armado().recordatorios.crear(actor, escritoDe(campos)),
    );
  },
});

export const editarRecordatorio = definirOperacion({
  nombre: "calendario.editar_recordatorio",
  descripcion:
    "Cambia un recordatorio o reunión del calendario. Se envían todos los campos, como al crearlo. Lo puede cambiar su responsable o un administrador.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({ id: ID, ...CAMPOS_DEL_RECORDATORIO }).strict(),
  async ejecutar({ actor }, { id, ...campos }) {
    return aceptado(
      await armado().recordatorios.editar(actor, id, escritoDe(campos)),
    );
  },
});

export const marcarRecordatorioHecho = definirOperacion({
  nombre: "calendario.marcar_recordatorio_hecho",
  descripcion:
    "Tilda o destilda como hecho un recordatorio que no se repite. En uno que se repite no hace nada: se termina con calendario.terminar_repeticion.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({ id: ID, hecho: z.boolean() }).strict(),
  async ejecutar({ actor }, { id, hecho }) {
    await armado().recordatorios.marcarHecho(actor, id, hecho);
    return { ok: true as const };
  },
});

export const terminarRepeticion = definirOperacion({
  nombre: "calendario.terminar_repeticion",
  descripcion:
    "Termina la repetición de un recordatorio: deja de ocurrir después de hoy.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({ id: ID }).strict(),
  async ejecutar({ actor }, { id }) {
    await armado().recordatorios.terminarRepeticion(actor, id);
    return { ok: true as const };
  },
});

export const borrarRecordatorio = definirOperacion({
  nombre: "calendario.borrar_recordatorio",
  descripcion:
    "Borra un recordatorio o reunión del calendario (baja lógica). Pedir confirmación antes. Lo puede borrar su responsable o un administrador.",
  tipo: "destructiva",
  usaIa: false,
  entrada: z.object({ id: ID }).strict(),
  async ejecutar({ actor }, { id }) {
    await armado().recordatorios.borrar(actor, id);
    return { ok: true as const };
  },
});

export const generarEnlaceDeSuscripcion = definirOperacion({
  nombre: "calendario.generar_enlace_de_suscripcion",
  descripcion:
    "Genera el enlace secreto (.ics) para suscribir el calendario propio en Google Calendar, Outlook o el celular: muestra lo mismo que /calendario, sin importes. Devuelve la url, que se muestra una sola vez. Si ya había uno, el anterior deja de andar.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({}).strict(),
  ejecutar: (llamador) => generarEnlace(String(llamador.actor.usuarioId)),
});

export const cortarEnlaceDeSuscripcion = definirOperacion({
  nombre: "calendario.cortar_enlace_de_suscripcion",
  descripcion:
    "Corta el enlace de suscripción del calendario propio: deja de andar ya, en todos los calendarios donde se haya pegado. Pedir confirmación antes.",
  tipo: "destructiva",
  usaIa: false,
  entrada: z.object({}).strict(),
  async ejecutar(llamador) {
    await cortarEnlace(String(llamador.actor.usuarioId));
    return { ok: true as const };
  },
});

export const estadoDeSuscripcionDelCalendario = definirOperacion({
  nombre: "calendario.estado_de_suscripcion",
  descripcion:
    "Dice si la persona tiene un enlace de suscripción del calendario activo, desde cuándo y cuándo se leyó por última vez. No devuelve el enlace.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object({}).strict(),
  ejecutar: (llamador) => estadoDeSuscripcion(String(llamador.actor.usuarioId)),
});

export const OPERACIONES_DE_CALENDARIO: readonly Operacion[] = [
  verCalendario,
  verRecordatorio,
  crearRecordatorio,
  editarRecordatorio,
  marcarRecordatorioHecho,
  terminarRepeticion,
  borrarRecordatorio,
  generarEnlaceDeSuscripcion,
  cortarEnlaceDeSuscripcion,
  estadoDeSuscripcionDelCalendario,
];
