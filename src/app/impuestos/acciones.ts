"use server";

import { redirect } from "next/navigation.js";
import { cerrarMes } from "../../server/operaciones/obligaciones.ts";
import type { EstadoFormulario } from "../_ui/formulario-abm.tsx";
import { ejecutarDesdePantalla } from "../_ui/operacion-desde-pantalla.ts";
import { estadoFiscal } from "./estado-fiscal.ts";
import { rutaDe } from "./ruta.ts";

export async function confirmarCierre(
  mes: string,
  ver: Parameters<typeof rutaDe>[1],
  aceptarFaltantes: boolean,
  _previo: EstadoFormulario,
  _formulario: FormData,
): Promise<EstadoFormulario> {
  const resultado = await ejecutarDesdePantalla(cerrarMes, {
    mes,
    aceptarFaltantes,
  });
  if (!resultado.ok) return estadoFiscal({}, resultado);
  redirect(`${rutaDe(mes, ver)}&cerrado=1`);
}
