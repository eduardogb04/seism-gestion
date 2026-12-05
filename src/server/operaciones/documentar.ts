/** `docs/operaciones.md`, generado desde el registro: no se edita a mano. */

import { z } from "zod";
import { OPERACIONES } from "./registro.ts";

type EsquemaJson = {
  readonly properties?: Readonly<Record<string, Record<string, unknown>>>;
  readonly required?: readonly string[];
};

function tipoDe(propiedad: Record<string, unknown>): string {
  if (Array.isArray(propiedad.enum)) {
    return propiedad.enum.map((v) => `\`${String(v)}\``).join(" \\| ");
  }
  const alternativas = propiedad.anyOf ?? propiedad.oneOf;
  if (Array.isArray(alternativas)) {
    return alternativas
      .map((a) => tipoDe(a as Record<string, unknown>))
      .join(" o ");
  }
  if (propiedad.type === "array") {
    return `lista de ${tipoDe((propiedad.items ?? {}) as Record<string, unknown>)}`;
  }
  return String(propiedad.type ?? "cualquiera");
}

function restricciones(propiedad: Record<string, unknown>): string {
  const partes: string[] = [];
  for (const [clave, etiqueta] of [
    ["minLength", "mín. largo"],
    ["maxLength", "máx. largo"],
    ["maxItems", "máx. elementos"],
    ["minimum", "mín."],
    ["maximum", "máx."],
    ["format", "formato"],
    ["pattern", "patrón"],
  ] as const) {
    // El patrón de un formato conocido (uuid) es ruido: alcanza con el formato.
    if (clave === "pattern" && propiedad.format !== undefined) {
      continue;
    }
    if (propiedad[clave] !== undefined) {
      partes.push(
        `${etiqueta} ${String(propiedad[clave])}`.replace(/\|/g, "\\|"),
      );
    }
  }
  return partes.join(", ");
}

export function documentarOperaciones(): string {
  const bloques = OPERACIONES.map((op) => {
    const esquema = z.toJSONSchema(op.entrada, {
      io: "input",
      unrepresentable: "any",
    }) as EsquemaJson;
    const obligatorios = new Set(esquema.required ?? []);
    const filas = Object.entries(esquema.properties ?? {}).map(
      ([nombre, propiedad]) =>
        `| ${nombre} | ${tipoDe(propiedad)} | ${obligatorios.has(nombre) ? "sí" : "no"} | ${restricciones(propiedad)} |`,
    );
    return [
      `### ${op.nombre}`,
      "",
      `Tipo: ${op.tipo}. Usa la IA del sistema: ${op.usaIa ? "sí" : "no"}.`,
      "",
      op.descripcion,
      "",
      ...(filas.length === 0
        ? ["Sin campos de entrada."]
        : [
            "| Campo | Tipo | Obligatorio | Restricciones |",
            "|---|---|---|---|",
            ...filas,
          ]),
      "",
    ].join("\n");
  });
  return [
    "# Operaciones",
    "",
    "Generado por `npm run operaciones:docs` desde `src/server/operaciones/`. No se edita a mano.",
    "",
    ...bloques,
  ].join("\n");
}
