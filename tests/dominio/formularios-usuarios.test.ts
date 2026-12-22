/** Los roles y la validación del id de usuario que llega de afuera (F0-32): lo que no es un UUID es `AUT-0008`. */

import { describe, expect, test } from "vitest";
import { datosDeUsuario } from "../../src/casos-uso/usuarios/formularios.ts";
import { ETIQUETAS_ROL, ROLES } from "../../src/casos-uso/usuarios/roles.ts";

const ID = "22222222-2222-4222-8222-222222222222";

function codigoAlFallar(trabajo: () => unknown): string | undefined {
  try {
    trabajo();
  } catch (error) {
    return (error as { codigo?: string }).codigo;
  }
  return undefined;
}

describe("los roles", () => {
  test("ROLES y sus etiquetas son los mismos: un rol nuevo no queda sin nombre", () => {
    expect([...ROLES].sort()).toEqual(Object.keys(ETIQUETAS_ROL).sort());
    expect(ROLES).toEqual(["administrador", "operador"]);
  });
});

describe("datosDeUsuario", () => {
  test("un UUID pasa", () => {
    expect(datosDeUsuario({ usuarioId: ID })).toBe(ID);
  });

  test.each([
    ["algo que no es un UUID", "no-es-un-id"],
    ["vacío", ""],
    ["nada", null],
  ])("%s es AUT-0008", (_caso, usuarioId) => {
    expect(codigoAlFallar(() => datosDeUsuario({ usuarioId }))).toBe(
      "AUT-0008",
    );
  });
});
