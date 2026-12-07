"use server";

import { redirect } from "next/navigation.js";
import * as operaciones from "../../../server/operaciones/obligaciones.ts";
import type { EstadoFormulario } from "../../_ui/formulario-abm.tsx";
import { ejecutarDesdePantalla } from "../../_ui/operacion-desde-pantalla.ts";
import { archivoSubidoEn, escritoEn } from "../../catalogo/_abm/escrito.ts";
import { estadoFiscal } from "../estado-fiscal.ts";

export async function guardarVencimiento(
  modo: "editar" | "presentar" | "pagar",
  id: string,
  anio: number,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const resultado =
    modo === "editar"
      ? await ejecutarDesdePantalla(operaciones.editarVencimiento, {
          ...escrito,
          id,
        })
      : modo === "presentar"
        ? await ejecutarDesdePantalla(
            operaciones.presentarVencimiento,
            { ...escrito, id },
            await archivoSubidoEn(formulario),
          )
        : await ejecutarDesdePantalla(operaciones.pagarVencimiento, { id });
  if (!resultado.ok) return estadoFiscal(escrito, resultado);
  redirect(`/impuestos/obligaciones?anio=${anio}&vencimiento=${id}`);
}
