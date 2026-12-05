/**
 * El registro de operaciones (O1, DISENO_CONECTOR_MCP §2): cada paso del
 * negocio se declara una vez —nombre, descripción, tipo, esquema de entrada y
 * `ejecutar`— y lo usan las pantallas, el asistente y, más adelante, el MCP.
 */

import type { z } from "zod";
import type { ErroresPorCampo } from "../../casos-uso/abm/abm.ts";
import type { ArchivoSubido } from "../../casos-uso/documentos/documentos.ts";
import type { Actor } from "../../dominio/compartido/actor.ts";
import type { Rol } from "../../puertos/repositorios/usuarios.ts";

export type TipoDeOperacion = "lectura" | "escritura" | "destructiva";

/**
 * Si la operación recibe un archivo. Nunca viaja dentro de la entrada JSON:
 * la pantalla lo saca del formulario y el MCP, de una subida confirmada (O4).
 */
export type UsoDeAdjunto = "no" | "opcional" | "obligatorio";

/** Los archivos de las filas repetidas de un formulario, por el número de fila. */
export type ArchivosPorFila = Readonly<Record<number, ArchivoSubido>>;

/** Quién llama: siempre una persona, con su rol leído del servidor (sesión o token), nunca de la entrada. */
export type Llamador = {
  readonly actor: Extract<Actor, { tipo: "persona" }>;
  readonly rol: Rol;
};

export type Operacion<E extends z.ZodObject = z.ZodObject, S = unknown> = {
  /** `modulo.verbo_objeto`, minúsculas y guion bajo. */
  readonly nombre: string;
  /** Texto FIJO en castellano para personas e IAs: qué hace, cuándo usarla, qué pide antes. Nunca armado con datos. */
  readonly descripcion: string;
  readonly tipo: TipoDeOperacion;
  /** `true` si llama a la IA del sistema. Esas nunca se publican por MCP (§5 bis). */
  readonly usaIa: boolean;
  /** Siempre `z.object({...}).strict()`. */
  readonly entrada: E;
  /** Por omisión, `"no"`. */
  readonly adjunto?: UsoDeAdjunto;
  /** `true` si además recibe un archivo por fila repetida (por ejemplo, el certificado de cada retención). Por omisión, no. */
  readonly adjuntosPorFila?: true;
  ejecutar(
    llamador: Llamador,
    entrada: z.output<E>,
    adjunto: ArchivoSubido | null,
    porFila: ArchivosPorFila,
  ): Promise<S>;
};

export const FORMATO_DE_NOMBRE = /^[a-z]+(_[a-z]+)*\.[a-z]+(_[a-z]+)*$/;

export function definirOperacion<E extends z.ZodObject, S>(
  op: Operacion<E, S>,
): Operacion<E, S> {
  return op;
}

/** Lo que tira `ejecutar` cuando el caso de uso rechazó campos (`{ ok: false, errores }`). */
export class RechazoPorCampos extends Error {
  readonly errores: ErroresPorCampo;
  constructor(errores: ErroresPorCampo) {
    super("campos");
    this.name = "RechazoPorCampos";
    this.errores = errores;
  }
}
