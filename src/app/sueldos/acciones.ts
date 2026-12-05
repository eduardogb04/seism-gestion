"use server";

/**
 * Las acciones de Sueldos (R13). Solo administradores: cada una pasa por el
 * registro de operaciones, que lo exige de nuevo con el rol de la sesión, porque ocultar un botón no protege nada. Un rechazo
 * vuelve a la pantalla con el motivo en `?error=`.
 */

import { redirect } from "next/navigation.js";
import { pantallaDeCodigo } from "../../casos-uso/sesion/errores.ts";
import type { TipoDeLiquidacion } from "../../dominio/sueldos/egresos.ts";
import type { ResultadoDeOperacion } from "../../server/operaciones/ejecutar.ts";
import * as operaciones from "../../server/operaciones/sueldos.ts";
import type { EstadoFormulario } from "../_ui/formulario-abm.tsx";
import { ejecutarDesdePantalla } from "../_ui/operacion-desde-pantalla.ts";
import { volverEnElLugar } from "../_ui/volver-en-el-lugar.ts";
import { rutaDe } from "./ruta.ts";

/** Lo que se le dice a la persona cuando la operación rechaza. */
function motivoDe(
  resultado: Extract<ResultadoDeOperacion<unknown>, { ok: false }>,
): string {
  if (resultado.codigo === "ENTRADA") {
    return (
      resultado.errores?._ ??
      Object.values(resultado.errores ?? {})[0] ??
      resultado.mensaje
    );
  }
  return resultado.codigo === "AUT-0003"
    ? "Solo administradores."
    : resultado.mensaje;
}

/** Vuelve a `ruta`; si la operación rechazó, con el motivo en `?error=`. */
async function terminar(
  ruta: string,
  resultado: ResultadoDeOperacion<unknown>,
): Promise<void> {
  if (!resultado.ok) {
    redirect(`${ruta}&error=${encodeURIComponent(motivoDe(resultado))}`);
  }
  await volverEnElLugar(ruta, { conParametros: true });
}

export async function liquidarElMes(
  periodo: string,
  tipo: TipoDeLiquidacion,
): Promise<void> {
  return terminar(
    rutaDe(periodo, tipo),
    await ejecutarDesdePantalla(operaciones.liquidarElMes, { periodo, tipo }),
  );
}

export async function registrarLiquidacion(
  liquidacionId: string,
  periodo: string,
  tipo: TipoDeLiquidacion,
): Promise<void> {
  return terminar(
    rutaDe(periodo, tipo),
    await ejecutarDesdePantalla(operaciones.registrarLiquidacion, {
      liquidacionId,
    }),
  );
}

export async function volverALiquidacionBorrador(
  liquidacionId: string,
  periodo: string,
  tipo: TipoDeLiquidacion,
): Promise<void> {
  return terminar(
    rutaDe(periodo, tipo),
    await ejecutarDesdePantalla(operaciones.volverALiquidacionBorrador, {
      liquidacionId,
    }),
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
  return terminar(
    rutaDe(periodo, tipo),
    await ejecutarDesdePantalla(operaciones.guardarCargasDelMes, {
      liquidacionId,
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
  const resultado = await ejecutarDesdePantalla(
    operaciones.guardarNetoDePersona,
    { liquidacionId, personalId, neto: escrito.neto },
  );
  if (!resultado.ok) {
    return resultado.codigo === "ENTRADA"
      ? { escrito, errores: resultado.errores ?? {} }
      : { escrito, errores: {}, error: pantallaDeCodigo(resultado.codigo) };
  }
  await volverEnElLugar(ruta, { conParametros: true });
  return { escrito, errores: {}, hecho: true };
}
