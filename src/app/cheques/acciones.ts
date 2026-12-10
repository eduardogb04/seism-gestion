"use server";

import { revalidatePath } from "next/cache.js";
import { pantallaDeCodigo } from "../../casos-uso/sesion/errores.ts";
import { depositar, rechazar } from "../../server/operaciones/cheques.ts";
import type { ResultadoDeOperacion } from "../../server/operaciones/ejecutar.ts";
import type { EstadoFormulario } from "../_ui/formulario-abm.tsx";
import { ejecutarDesdePantalla } from "../_ui/operacion-desde-pantalla.ts";
import { escritoEn } from "../catalogo/_abm/escrito.ts";

function terminar(
  escrito: EstadoFormulario["escrito"],
  resultado: ResultadoDeOperacion<unknown>,
): EstadoFormulario {
  if (resultado.ok) {
    revalidatePath("/cheques");
    return { escrito, errores: {}, hecho: true };
  }
  if (resultado.codigo === "ENTRADA") {
    return {
      escrito,
      errores: {
        ...resultado.errores,
        _:
          resultado.errores?._ ??
          Object.values(resultado.errores ?? {})[0] ??
          resultado.mensaje,
      },
    };
  }
  return { escrito, errores: {}, error: pantallaDeCodigo(resultado.codigo) };
}

export async function confirmarDeposito(
  ids: readonly string[],
  _previo: EstadoFormulario,
  formulario: FormData,
) {
  const escrito = escritoEn(formulario);
  return terminar(
    escrito,
    await ejecutarDesdePantalla(depositar, {
      ids,
      cuentaBancoId: escrito.cuentaBancoId,
      fecha: escrito.fecha,
      fechaAcreditacion: escrito.fechaAcreditacion || undefined,
    }),
  );
}

export async function confirmarRechazo(
  id: string,
  _previo: EstadoFormulario,
  formulario: FormData,
) {
  const escrito = escritoEn(formulario);
  return terminar(
    escrito,
    await ejecutarDesdePantalla(rechazar, {
      id,
      fecha: escrito.fecha,
      motivo: escrito.motivo,
    }),
  );
}
