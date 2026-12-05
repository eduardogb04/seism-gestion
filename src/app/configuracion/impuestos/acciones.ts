"use server";

/**
 * Guardar la configuración de Impuestos (B2b). Solo administradores: se exige
 * de nuevo con la sesión. Un dato inválido vuelve a la pantalla con el motivo
 * en `?error=`.
 */

import { redirect } from "next/navigation.js";
import * as operaciones from "../../../server/operaciones/configuracion.ts";
import { ejecutarDesdePantalla } from "../../_ui/operacion-desde-pantalla.ts";

const RUTA = "/configuracion/impuestos";

const volverConError = (mensaje: string): never =>
  redirect(`${RUTA}?error=${encodeURIComponent(mensaje)}`);

export async function guardarImpuestos(formulario: FormData): Promise<void> {
  const texto = (nombre: string) => String(formulario.get(nombre) ?? "");
  const jurisdicciones: {
    jurisdiccion: string;
    coeficiente: string;
    alicuota: string;
  }[] = [];
  const cantidad = Number(texto("cantidad")) || 0;
  for (let i = 0; i < cantidad; i++) {
    const jurisdiccion = texto(`jur_${i}`);
    if (jurisdiccion === "" || formulario.get(`quitar_${i}`) !== null) {
      continue;
    }
    jurisdicciones.push({
      jurisdiccion,
      coeficiente: texto(`coef_${i}`),
      alicuota: texto(`alic_${i}`),
    });
  }
  const resultado = await ejecutarDesdePantalla(operaciones.guardarImpuestos, {
    regimen: texto("regimen") === "local" ? "local" : "convenio_multilateral",
    jurisdiccionLocal: texto("jurisdiccionLocal"),
    jurisdicciones,
    saldoInicialIva: texto("saldoInicialIva"),
    saldoDesde: texto("saldoDesde"),
  });
  if (!resultado.ok) {
    return volverConError(
      resultado.codigo === "ENTRADA"
        ? (resultado.errores?._ ?? resultado.mensaje)
        : resultado.codigo === "AUT-0003"
          ? "Solo administradores."
          : resultado.mensaje,
    );
  }
  redirect(RUTA);
}
