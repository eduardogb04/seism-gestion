/**
 * Puertos del asistente (A2, `Specs/DISENO_AGENTE_IA.md`): lo que el
 * asistente le pide a un modelo con herramientas, a donde guarda sus
 * conversaciones y lo que le puede pedir al resto del sistema. Nadie más habla
 * con el modelo: el único que usa `AdaptadorConversacionIa` es el caso de uso
 * `conversar` (`src/casos-uso/ia/conversar.ts`), que controla el tope y deja
 * la fila de `uso_ia`.
 */
import type { MicroUsd } from "../dominio/compartido/micro-usd.ts";
import type { FechaHora } from "../dominio/compartido/reloj.ts";
import type { ValorJson } from "./ia.ts";

/** Lo que el modelo pide hacer: el nombre de la herramienta y sus argumentos tal cual los escribió (texto JSON). */
export type LlamadaDelModelo = {
  readonly id: string;
  readonly nombre: string;
  readonly argumentos: string;
};

export type MensajeParaModelo =
  | { readonly rol: "system"; readonly contenido: string }
  | { readonly rol: "user"; readonly contenido: string }
  | {
      readonly rol: "assistant";
      readonly contenido: string | null;
      readonly llamadas: readonly LlamadaDelModelo[];
    }
  | {
      readonly rol: "tool";
      readonly llamadaId: string;
      readonly contenido: string;
    };

/** Una herramienta que se le ofrece al modelo: nombre, para qué sirve y el esquema JSON de sus argumentos. */
export type DefinicionDeHerramienta = {
  readonly nombre: string;
  readonly descripcion: string;
  readonly parametros: ValorJson;
};

export type PreguntaConversacion = {
  readonly perfil: string;
  readonly versionPrompt: string;
  readonly mensajes: readonly MensajeParaModelo[];
  readonly herramientas: readonly DefinicionDeHerramienta[];
};

/** Lo que contestó el modelo: texto, pedidos de herramientas, o las dos cosas. */
export type RespuestaConversacion = {
  readonly contenido: string | null;
  readonly llamadas: readonly LlamadaDelModelo[];
  readonly modelo: string;
  readonly versionPrompt: string;
  readonly costoMicroUsd: MicroUsd;
  readonly tokens: number;
};

export type AdaptadorConversacionIa = {
  conversar(pregunta: PreguntaConversacion): Promise<RespuestaConversacion>;
};

// ---------------------------------------------------------------- guardado

export type RolDeMensaje = "persona" | "asistente" | "herramienta";

export type MensajeGuardado = {
  readonly id: string;
  readonly usuarioId: string;
  readonly conversacionId: string;
  readonly rol: RolDeMensaje;
  readonly contenido: ValorJson;
  readonly creadoEn: FechaHora;
};

/** `usar_operacion` es cualquier operación del registro; el nombre y la entrada viajan en los argumentos de la propuesta. */
export type AccionDeHacer = "usar_operacion" | "registrar_egreso_desde_adjunto";

export type EstadoDePropuesta =
  | "pendiente"
  | "confirmada"
  | "cancelada"
  | "vencida"
  | "fallida";

/** Lo que se le muestra a la persona para que confirme: lo arma el sistema con datos de la base. */
export type FichaDePropuesta = {
  readonly titulo: string;
  readonly lineas: readonly string[];
  /** Una operación que no se deshace desde el asistente: el botón «Sí» va en rojo. */
  readonly destructiva?: boolean;
};

export type Propuesta = {
  readonly id: string;
  readonly usuarioId: string;
  readonly conversacionId: string;
  readonly accion: AccionDeHacer;
  readonly argumentos: ValorJson;
  readonly ficha: FichaDePropuesta;
  readonly estado: EstadoDePropuesta;
  readonly venceEn: FechaHora;
  readonly creadoEn: FechaHora;
};

export type RepositorioAsistente = {
  agregarMensaje(mensaje: {
    readonly usuarioId: string;
    readonly conversacionId: string;
    readonly rol: RolDeMensaje;
    readonly contenido: ValorJson;
    readonly en: FechaHora;
  }): Promise<string>;
  /** Los últimos `cantidad` mensajes de la conversación, del más viejo al más nuevo. */
  mensajesDe(
    usuarioId: string,
    conversacionId: string,
    cantidad: number,
  ): Promise<readonly MensajeGuardado[]>;
  conversacionEsDe(usuarioId: string, conversacionId: string): Promise<boolean>;
  /** La conversación con el mensaje más reciente de la persona, si tiene alguna. */
  ultimaConversacion(usuarioId: string): Promise<string | null>;
  /** Cuántos mensajes escribió la persona desde `desde`. */
  contarMensajesDeLaPersona(
    usuarioId: string,
    desde: FechaHora,
  ): Promise<number>;
  /** Se queda con las últimas `conservar` conversaciones de la persona y descarta el resto. */
  recortarConversaciones(usuarioId: string, conservar: number): Promise<void>;
  crearPropuesta(propuesta: Propuesta): Promise<void>;
  /** La propuesta pendiente más reciente de la persona, venza o no (lo decide quien llama). */
  propuestaPendiente(usuarioId: string): Promise<Propuesta | null>;
  propuestaPorId(id: string): Promise<Propuesta | null>;
  /** Cambia el estado solo si todavía es `de`: devuelve `false` si otro ya la resolvió (nunca se ejecuta dos veces). */
  resolverPropuesta(resolucion: {
    readonly id: string;
    readonly de: EstadoDePropuesta;
    readonly a: EstadoDePropuesta;
    readonly en: FechaHora;
    readonly resultado: string | null;
  }): Promise<boolean>;
};

// ------------------------------------------------- lo que pide al sistema

/** Quién habla con el asistente: sus permisos son los del asistente. */
export type Persona = {
  readonly usuarioId: string;
  readonly rol: string;
};

export type PreparacionDeAccion =
  | {
      readonly ok: true;
      readonly ficha: FichaDePropuesta;
      /** Los argumentos ya validados y reducidos a lo que hace falta para ejecutar. */
      readonly argumentos: ValorJson;
    }
  | { readonly ok: false; readonly motivo: string };

export type EjecucionDeAccion =
  | {
      readonly ok: true;
      readonly mensaje: string;
      /** Una pantalla interna del sistema, o `null`. */
      readonly enlace: string | null;
    }
  | { readonly ok: false; readonly mensaje: string };

export type UsoDeOperacion =
  | { readonly tipo: "dato"; readonly valor: ValorJson }
  | {
      readonly tipo: "propuesta";
      readonly ficha: FichaDePropuesta;
      readonly argumentos: ValorJson;
    }
  | { readonly tipo: "error"; readonly motivo: string };

export type ArgumentosDeAgenda = {
  readonly desde: string;
  readonly hasta: string;
};
export type ArgumentosDeEgreso = {
  readonly adjuntoId: string;
  readonly servicio: string | null;
  readonly gastosGenerales: boolean;
  /** El CUIT que escribió la persona porque no se leyó en el comprobante. */
  readonly cuitProveedor: string | null;
  /** Registrarlo sin proveedor: la persona no tiene el CUIT. */
  readonly sinProveedor: boolean;
};

/** Todo lo que el asistente puede pedirle al sistema, siempre con la persona que habla. */
export type ServiciosDelAsistente = {
  buscar(persona: Persona, texto: string): Promise<ValorJson>;
  servicio(persona: Persona, codigo: string): Promise<ValorJson>;
  porCobrar(persona: Persona): Promise<ValorJson>;
  porPagar(persona: Persona): Promise<ValorJson>;
  agenda(persona: Persona, rango: ArgumentosDeAgenda): Promise<ValorJson>;
  facturado(persona: Persona, mes: string): Promise<ValorJson>;
  /** Busca en el registro de operaciones (las mismas de la pantalla) por nombre y descripción: hasta 8, con el esquema de su entrada. */
  buscarOperaciones(persona: Persona, texto: string): Promise<ValorJson>;
  /**
   * Una operación del registro: la lectura se ejecuta y devuelve su dato; una
   * escritura o destructiva NO se ejecuta, queda validada como propuesta.
   */
  usarOperacion(
    persona: Persona,
    nombre: string,
    entrada: unknown,
  ): Promise<UsoDeOperacion>;
  prepararEgreso(
    persona: Persona,
    argumentos: ArgumentosDeEgreso,
  ): Promise<PreparacionDeAccion>;
  /** Hace lo propuesto con la persona como actor: vuelve a validar todo contra la base. */
  ejecutar(
    persona: Persona,
    accion: AccionDeHacer,
    argumentos: ValorJson,
    propuestaId: string,
  ): Promise<EjecucionDeAccion>;
  /** El nombre del archivo adjunto si existe y es de la persona; si no, `null`. Solo se le muestra a la persona. */
  nombreDeAdjunto(persona: Persona, id: string): Promise<string | null>;
};
