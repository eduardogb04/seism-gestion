/**
 * La puerta de las acciones de pantalla al registro de operaciones: la
 * persona y su rol salen **solo** de la sesión validada, nunca de un campo.
 *
 * `ejecutarConArchivoDesdePantalla` suma el archivo del formulario: el elegido
 * en el campo o, si no hay, el que subió el lector de comprobantes (campo
 * oculto `subidaId`), leído como lo lee el conector: solo una subida recibida
 * de la misma persona, y se gasta recién si la operación salió bien.
 */

import { redirect } from "next/navigation.js";
import type { z } from "zod";
import type { Escrito } from "../../casos-uso/abm/definicion.ts";
import type { ArchivoSubido } from "../../casos-uso/documentos/documentos.ts";
import { actorDeSesion } from "../../casos-uso/sesion/acceso.ts";
import { codigoDeError } from "../../casos-uso/sesion/errores.ts";
import { log } from "../../infraestructura/log.ts";
import {
  ejecutarOperacion,
  type ResultadoDeOperacion,
} from "../../server/operaciones/ejecutar.ts";
import type {
  ArchivosPorFila,
  Llamador,
  Operacion,
} from "../../server/operaciones/operacion.ts";
import { leerSubida, marcarSubidaUsada } from "../../server/subidas.ts";
import { DESTINO_SIN_SESION, sesionExigida } from "../(auth)/sesion-actual.ts";
import { archivoSubidoEn } from "../catalogo/_abm/escrito.ts";

/** El campo oculto donde el lector de comprobantes deja la subida del archivo leído. */
export const CAMPO_SUBIDA = "subidaId";

/** La persona de la sesión (sin sesión redirige a AUT-0002). */
async function llamadorDeSesion(): Promise<Llamador> {
  const sesion = await sesionExigida();
  const actor = actorDeSesion(sesion);
  if (actor.tipo !== "persona") {
    redirect(DESTINO_SIN_SESION);
  }
  return { actor, rol: sesion.usuario.rol };
}

async function ejecutarCon<E extends z.ZodObject, S>(
  llamador: Llamador,
  op: Operacion<E, S>,
  entradaCruda: unknown,
  adjunto: ArchivoSubido | null,
  porFila: ArchivosPorFila,
): Promise<ResultadoDeOperacion<S>> {
  const resultado = await ejecutarOperacion(
    op,
    llamador,
    entradaCruda,
    adjunto,
    porFila,
  );
  if (!resultado.ok && resultado.codigo === "AUT-0002") {
    redirect(DESTINO_SIN_SESION);
  }
  return resultado;
}

/** Arma el `Llamador` con la sesión (sin sesión redirige a AUT-0002) y corre la operación. */
export async function ejecutarDesdePantalla<E extends z.ZodObject, S>(
  op: Operacion<E, S>,
  entradaCruda: unknown,
  adjunto: ArchivoSubido | null = null,
  porFila: ArchivosPorFila = {},
): Promise<ResultadoDeOperacion<S>> {
  return ejecutarCon(
    await llamadorDeSesion(),
    op,
    entradaCruda,
    adjunto,
    porFila,
  );
}

/**
 * Como `ejecutarDesdePantalla`, con el archivo del formulario: el elegido en
 * el campo gana; si no hay y vino `subidaId`, el de esa subida. Una subida
 * ajena, vencida o ya usada vuelve como error del campo `subidaId`.
 */
export async function ejecutarConArchivoDesdePantalla<E extends z.ZodObject, S>(
  op: Operacion<E, S>,
  entradaCruda: unknown,
  formulario: FormData,
): Promise<ResultadoDeOperacion<S>> {
  const llamador = await llamadorDeSesion();
  const elegido = await archivoSubidoEn(formulario);
  const pedida = formulario.get(CAMPO_SUBIDA);
  const subidaId =
    elegido === null &&
    (op.adjunto ?? "no") !== "no" &&
    typeof pedida === "string" &&
    pedida !== ""
      ? pedida
      : null;
  let adjunto = elegido;
  if (subidaId !== null) {
    try {
      adjunto = await leerSubida(llamador, subidaId);
    } catch (falla) {
      if (codigoDeError(falla) === null) {
        throw falla;
      }
      return {
        ok: false,
        codigo: "ENTRADA",
        mensaje: "Revisá los datos.",
        errores: {
          [CAMPO_SUBIDA]:
            "El archivo leído ya no está disponible: quitalo y adjuntalo a mano en Comprobante.",
        },
      };
    }
  }
  const resultado = await ejecutarCon(llamador, op, entradaCruda, adjunto, {});
  if (resultado.ok && subidaId !== null) {
    // Como en el conector: se gasta solo con la operación hecha.
    await marcarSubidaUsada(subidaId).catch(() => undefined);
  }
  return resultado;
}

/** Del `Escrito` de un formulario, solo las claves que declara el esquema (Next agrega campos propios). */
export function soloCamposDe(
  esquema: z.ZodObject,
  escrito: Escrito,
): Record<string, string> {
  const campos: Record<string, string> = {};
  for (const clave of Object.keys(esquema.shape)) {
    const valor = escrito[clave];
    if (valor !== undefined) {
      campos[clave] = valor;
    }
  }
  // Un campo completo que la operación no conoce se perdería callado: queda en el
  // log por su nombre, nunca con su valor. Los de Next empiezan con «$»
  // y las filas (`retencion.0.tipo`) las arma cada acción.
  const descartados = Object.keys(escrito).filter(
    (clave) =>
      !(clave in esquema.shape) &&
      !clave.startsWith("$") &&
      !clave.includes(".") &&
      escrito[clave] !== "",
  );
  if (descartados.length > 0) {
    log.warn({ descartados }, "campos del formulario que la operación no toma");
  }
  return campos;
}
