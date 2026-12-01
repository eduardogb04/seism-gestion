"use server";

/**
 * Guardar la configuración de Impuestos (B2b). Solo administradores: se exige
 * de nuevo con la sesión. Un dato inválido vuelve a la pantalla con el motivo
 * en `?error=`.
 */

import { redirect } from "next/navigation.js";
import {
  type ConfiguracionImpuestos,
  guardarConfiguracion,
} from "../../../server/impuestos.ts";
import { accesoDeAdministrador } from "../../(auth)/sesion-actual.ts";

const RUTA = "/configuracion/impuestos";

const volverConError = (mensaje: string): never =>
  redirect(`${RUTA}?error=${encodeURIComponent(mensaje)}`);

/** `0,5230` o `0.5230` en enteros de `decimales` cifras; vacío es `null`; otra cosa, `undefined`. */
function aEntero(
  texto: string,
  decimales: number,
  maximo: number,
): number | null | undefined {
  const limpio = texto.trim().replace(",", ".");
  if (limpio === "") {
    return null;
  }
  if (!/^\d+(\.\d+)?$/.test(limpio)) {
    return undefined;
  }
  const valor = Math.round(Number(limpio) * 10 ** decimales);
  return valor > maximo ? undefined : valor;
}

/** `1234,56` o `1.234,56` en centavos. */
function aCentavos(texto: string): bigint | undefined {
  const limpio = texto.trim();
  if (limpio === "") {
    return 0n;
  }
  const normal = limpio.includes(",")
    ? limpio.replace(/\./g, "").replace(",", ".")
    : limpio;
  if (!/^\d{1,13}(\.\d{1,2})?$/.test(normal)) {
    return undefined;
  }
  const [enteros = "0", decimales = ""] = normal.split(".");
  return BigInt(enteros) * 100n + BigInt(decimales.padEnd(2, "0") || "0");
}

export async function guardarImpuestos(formulario: FormData): Promise<void> {
  const acceso = await accesoDeAdministrador();
  if (acceso.tipo !== "permitido") {
    return volverConError("Solo administradores.");
  }
  const texto = (nombre: string) => String(formulario.get(nombre) ?? "");
  const regimen =
    texto("regimen") === "local" ? "local" : "convenio_multilateral";
  const jurisdicciones: {
    jurisdiccion: string;
    coeficiente: number | null;
    alicuota: number | null;
  }[] = [];
  const cantidad = Number(texto("cantidad")) || 0;
  for (let i = 0; i < cantidad; i++) {
    const jurisdiccion = texto(`jur_${i}`);
    if (jurisdiccion === "" || formulario.get(`quitar_${i}`) !== null) {
      continue;
    }
    if (jurisdicciones.some((j) => j.jurisdiccion === jurisdiccion)) {
      return volverConError(`La jurisdicción ${jurisdiccion} está repetida.`);
    }
    const coeficiente = aEntero(texto(`coef_${i}`), 4, 10000);
    const alicuota = aEntero(texto(`alic_${i}`), 2, 10000);
    if (coeficiente === undefined) {
      return volverConError(
        `${jurisdiccion}: el coeficiente va entre 0 y 1 (por ejemplo 0,5230).`,
      );
    }
    if (alicuota === undefined) {
      return volverConError(
        `${jurisdiccion}: la alícuota va en % entre 0 y 100 (por ejemplo 3,5).`,
      );
    }
    jurisdicciones.push({ jurisdiccion, coeficiente, alicuota });
  }
  const jurisdiccionLocal = texto("jurisdiccionLocal");
  const saldoInicialIva = aCentavos(texto("saldoInicialIva"));
  if (saldoInicialIva === undefined) {
    return volverConError("El saldo a favor inicial no es un importe válido.");
  }
  const saldoDesde = texto("saldoDesde");
  if (saldoDesde !== "" && !/^\d{4}-(0[1-9]|1[0-2])$/.test(saldoDesde)) {
    return volverConError("El mes del saldo inicial no es válido.");
  }
  if (saldoInicialIva > 0n && saldoDesde === "") {
    return volverConError("Indicá desde qué mes rige el saldo inicial.");
  }
  const config: ConfiguracionImpuestos = {
    regimen,
    jurisdiccionLocal:
      jurisdiccionLocal === "" ? "catamarca" : jurisdiccionLocal,
    jurisdicciones,
    saldoInicialIva,
    saldoDesde: saldoDesde === "" ? null : saldoDesde,
  };
  await guardarConfiguracion(acceso.actor, config);
  redirect(RUTA);
}
