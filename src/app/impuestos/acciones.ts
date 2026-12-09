"use server";

import { redirect } from "next/navigation.js";
import {
  cargarComprasArca,
  confirmarCoincidenciaArca,
  descartarLineaArca,
  subirCruceArca,
} from "../../server/operaciones/cruce-arca.ts";
import type { ResultadoDeOperacion } from "../../server/operaciones/ejecutar.ts";
import { cerrarMes } from "../../server/operaciones/obligaciones.ts";
import type { EstadoFormulario } from "../_ui/formulario-abm.tsx";
import { ejecutarDesdePantalla } from "../_ui/operacion-desde-pantalla.ts";
import { archivoSubidoEn } from "../catalogo/_abm/escrito.ts";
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

async function terminarCruce(
  mes: string,
  resultado: ResultadoDeOperacion<unknown>,
) {
  if (resultado.ok) redirect(rutaDe(mes, "arca"));
  return (
    resultado.errores?._ ??
    Object.values(resultado.errores ?? {})[0] ??
    resultado.mensaje
  );
}

export async function subirExcelArca(
  mes: string,
  _previo: string | null,
  formulario: FormData,
) {
  return terminarCruce(
    mes,
    await ejecutarDesdePantalla(
      subirCruceArca,
      { mes },
      await archivoSubidoEn(formulario),
    ),
  );
}

export async function cargarLoteArca(
  mes: string,
  cruceId: string,
  _previo: string | null,
  formulario: FormData,
) {
  return terminarCruce(
    mes,
    await ejecutarDesdePantalla(cargarComprasArca, {
      cruceId,
      lineas: formulario.getAll("lineas"),
      cuentaId: formulario.get("cuentaId"),
    }),
  );
}

export async function decidirLineaArca(
  mes: string,
  lineaId: string,
  egresoId: string | null,
  _previo: string | null,
  _formulario: FormData,
) {
  return terminarCruce(
    mes,
    egresoId
      ? await ejecutarDesdePantalla(confirmarCoincidenciaArca, {
          lineaId,
          egresoId,
        })
      : await ejecutarDesdePantalla(descartarLineaArca, { lineaId }),
  );
}
