/**
 * Esquemas de entrada armados desde los campos de un formulario del molde
 * (`CamposAbm`). Aceptan las dos formas: el JSON tipado (MCP) y los textos del
 * formulario (`""` = ausente). Solo tipan y limitan largos: las reglas de cada
 * campo las sigue aplicando el caso de uso, que recibe un `Escrito`.
 */

import { z } from "zod";
import { nombreDeFuente } from "../../casos-uso/abm/cambio.ts";
import {
  type CampoAbm,
  type CamposAbm,
  MARCADA,
  nombreDeMoneda,
} from "../../casos-uso/abm/definicion.ts";

const ausente = (valor: unknown) =>
  valor === "" || valor === null ? undefined : valor;

const texto = (maximo: number) => z.string().max(maximo);
const numero = z.union([z.number(), z.string().max(30)]);
/** La fuente de un tipo de cambio es texto libre: «Banco Nación, vendedor, 22/12/2026». */
export const LARGO_DE_FUENTE = 200;
const siNo = z.union([z.boolean(), z.enum(["si", "on", "true", "false", ""])]);
const id = z.string().max(64);
const dia = z.string().max(10);

/** El esquema de un campo; `null` si no viaja en la entrada (el archivo va aparte). */
function esquemaDe(campo: CampoAbm): z.ZodType | null {
  switch (campo.tipo) {
    case "texto":
      return texto(500);
    case "textoLargo":
      return texto(5000);
    case "opcion":
      return z.enum(
        campo.opciones.map((opcion) => opcion.valor) as [string, ...string[]],
      );
    case "numero":
    case "tipoDeCambio":
    case "importe":
      return numero;
    case "siNo":
      return siNo;
    case "relacion":
    case "servicio":
      return id;
    case "fecha":
      return dia;
    case "lista":
      return z.union([z.array(texto(500)).max(200), texto(50_000)]);
    case "archivo":
      return null;
  }
}

/** Los campos que acompañan a otros en el formulario (la moneda del importe, la fuente del tipo de cambio). */
function companeros(
  nombre: string,
  campo: CampoAbm,
): Record<string, z.ZodType> {
  if (campo.tipo === "importe") {
    return { [nombreDeMoneda(nombre)]: texto(10) };
  }
  if (campo.tipo === "tipoDeCambio") {
    return { [nombreDeFuente(nombre)]: texto(LARGO_DE_FUENTE) };
  }
  return {};
}

/**
 * Las claves del esquema, todas opcionales: que falte un campo obligatorio lo
 * dice el caso de uso con su mensaje de siempre. `extra` suma claves propias de
 * la operación (ids, flags) que no son campos del formulario.
 */
export function formaDeCampos(campos: CamposAbm): Record<string, z.ZodType> {
  const forma: Record<string, z.ZodType> = {};
  for (const [nombre, campo] of campos) {
    const esquema = esquemaDe(campo);
    if (esquema === null) {
      continue;
    }
    forma[nombre] = z.preprocess(ausente, esquema.optional());
    for (const [clave, extra] of Object.entries(companeros(nombre, campo))) {
      forma[clave] = z.preprocess(ausente, extra.optional());
    }
  }
  return forma;
}

/** `z.object(formaDeCampos(campos)).strict()`, con claves propias de la operación. */
export function entradaDeCampos<X extends Record<string, z.ZodType>>(
  campos: CamposAbm,
  extra?: X,
) {
  return z
    .object({ ...formaDeCampos(campos), ...(extra ?? ({} as X)) })
    .strict();
}

/** El `Escrito` (todo texto) que espera el caso de uso, con las claves de `campos` y sus compañeros. */
export function escritoDeCampos(
  campos: CamposAbm,
  entrada: Readonly<Record<string, unknown>>,
): Record<string, string> {
  const claves = Object.keys(formaDeCampos(campos));
  const escrito: Record<string, string> = {};
  for (const clave of claves) {
    const valor = entrada[clave];
    if (valor === undefined || valor === null) {
      continue;
    }
    if (typeof valor === "boolean" || valor === "false") {
      if (valor === true) {
        escrito[clave] = MARCADA;
      }
      continue;
    }
    if (valor === "on" || valor === "true") {
      escrito[clave] = MARCADA;
      continue;
    }
    escrito[clave] = Array.isArray(valor) ? valor.join("\n") : String(valor);
  }
  return escrito;
}
