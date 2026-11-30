/** Sueldos (R13): cómo está contratada cada persona del padrón. */

export const MODALIDADES = [
  { valor: "relacion_de_dependencia", etiqueta: "Relación de dependencia" },
  { valor: "monotributo", etiqueta: "Monotributo" },
  { valor: "eventual", etiqueta: "Eventual" },
] as const;

export const VALORES_DE_MODALIDAD = [
  "relacion_de_dependencia",
  "monotributo",
  "eventual",
] as const;
