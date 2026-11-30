"use server";

/**
 * Las acciones de Sueldos (R13). Solo administradores: cada una lo exige de
 * nuevo con la sesión, porque ocultar un botón no protege nada. Un rechazo
 * vuelve a la pantalla con el motivo en `?error=`.
 */

import { redirect } from "next/navigation.js";
import { pantallaDeCodigo } from "../../casos-uso/sesion/errores.ts";
import type { Actor } from "../../dominio/compartido/actor.ts";
import type { TipoDeLiquidacion } from "../../dominio/sueldos/egresos.ts";
import {
  ErrorDeSueldos,
  guardarCargasYPago,
  guardarNeto,
  liquidarMes,
  registrar,
  volverABorrador,
} from "../../server/sueldos.ts";
import type { EstadoFormulario } from "../_ui/formulario-abm.tsx";
import { volverEnElLugar } from "../_ui/volver-en-el-lugar.ts";
import { accesoDeAdministrador } from "../(auth)/sesion-actual.ts";
import { rutaDe } from "./ruta.ts";

async function comoAdministrador(): Promise<Actor | null> {
  const acceso = await accesoDeAdministrador();
  return acceso.tipo === "permitido" ? acceso.actor : null;
}

async function ejecutar(
  ruta: string,
  trabajo: (actor: Actor) => Promise<void>,
): Promise<void> {
  const actor = await comoAdministrador();
  if (actor === null) {
    redirect(`${ruta}&error=${encodeURIComponent("Solo administradores.")}`);
  }
  try {
    await trabajo(actor);
  } catch (error) {
    if (error instanceof ErrorDeSueldos) {
      redirect(`${ruta}&error=${encodeURIComponent(error.message)}`);
    }
    throw error;
  }
  await volverEnElLugar(ruta, { conParametros: true });
}

export async function liquidarElMes(
  periodo: string,
  tipo: TipoDeLiquidacion,
): Promise<void> {
  return ejecutar(rutaDe(periodo, tipo), (actor) =>
    liquidarMes(actor, periodo, tipo),
  );
}

export async function registrarLiquidacion(
  liquidacionId: string,
  periodo: string,
  tipo: TipoDeLiquidacion,
): Promise<void> {
  return ejecutar(rutaDe(periodo, tipo), (actor) =>
    registrar(actor, liquidacionId),
  );
}

export async function volverALiquidacionBorrador(
  liquidacionId: string,
  periodo: string,
  tipo: TipoDeLiquidacion,
): Promise<void> {
  return ejecutar(rutaDe(periodo, tipo), (actor) =>
    volverABorrador(actor, liquidacionId),
  );
}

export async function guardarCargasDelMes(
  liquidacionId: string,
  periodo: string,
  tipo: TipoDeLiquidacion,
  formulario: FormData,
): Promise<void> {
  const texto = (campo: string) => {
    const valor = formulario.get(campo);
    return typeof valor === "string" ? valor : "";
  };
  return ejecutar(rutaDe(periodo, tipo), (actor) =>
    guardarCargasYPago(actor, liquidacionId, {
      cargas: texto("cargas"),
      vencimientoCargas: texto("vencimientoCargas"),
      fechaPago: texto("fechaPago"),
    }),
  );
}

/** El neto de una persona, desde la fila editable: el error vuelve en la fila. */
export async function guardarNetoDePersona(
  liquidacionId: string,
  personalId: string,
  ruta: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const valor = formulario.get("neto");
  const escrito = { neto: typeof valor === "string" ? valor : "" };
  const actor = await comoAdministrador();
  if (actor === null) {
    return { escrito, errores: {}, error: pantallaDeCodigo("AUT-0003") };
  }
  try {
    await guardarNeto(actor, liquidacionId, personalId, escrito.neto);
  } catch (error) {
    if (error instanceof ErrorDeSueldos) {
      return { escrito, errores: { neto: error.message } };
    }
    throw error;
  }
  await volverEnElLugar(ruta, { conParametros: true });
  return { escrito, errores: {}, hecho: true };
}
