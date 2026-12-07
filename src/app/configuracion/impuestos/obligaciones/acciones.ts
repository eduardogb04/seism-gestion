"use server";

import { redirect } from "next/navigation.js";
import * as operaciones from "../../../../server/operaciones/obligaciones.ts";
import type { EstadoFormulario } from "../../../_ui/formulario-abm.tsx";
import { ejecutarDesdePantalla } from "../../../_ui/operacion-desde-pantalla.ts";
import { escritoEn } from "../../../catalogo/_abm/escrito.ts";
import { estadoFiscal } from "../../../impuestos/estado-fiscal.ts";

const PADRON = "/configuracion/impuestos/obligaciones";

export async function guardarPadron(
  id: string | null,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const resultado = await ejecutarDesdePantalla(operaciones.guardarObligacion, {
    ...escrito,
    ...(id === null ? {} : { id }),
  });
  if (!resultado.ok) return estadoFiscal(escrito, resultado);
  redirect(PADRON);
}

export async function generarAnio(
  anio: number,
  _previo: EstadoFormulario,
  _formulario: FormData,
): Promise<EstadoFormulario> {
  const resultado = await ejecutarDesdePantalla(
    operaciones.generarVencimientos,
    { anio },
  );
  if (!resultado.ok) return estadoFiscal({}, resultado);
  redirect(
    `/impuestos/obligaciones?anio=${anio}&generados=${resultado.valor.count}`,
  );
}
