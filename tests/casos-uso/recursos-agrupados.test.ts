/**
 * Lo que se ve de los recursos de un servicio (F6-02): *Humanos* y *Materiales*,
 * cada uno con sus filas. Datos inventados.
 */

import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { RecursosAgrupados } from "../../src/app/servicios/_piezas/recursos-agrupados.tsx";
import type { DetalleDePlanificacion } from "../../src/casos-uso/servicios/planificacion.ts";

const ACCIONES = {
  cargar: async () => ({ escrito: {}, errores: {} }),
  editar: async () => ({ escrito: {}, errores: {} }),
  quitar: async () => undefined,
  aplicarPlantilla: async () => undefined,
};

/** La pieza es asíncrona (R-front): se renderiza en streaming y se espera a que termine. */
async function textoDe(
  recursos: DetalleDePlanificacion["recursos"],
): Promise<string> {
  const detalle: DetalleDePlanificacion = {
    hitos: [],
    recursos,
    plantillas: [],
    plantillasDeRecursos: [],
    planificable: true,
    tildable: false,
    facturable: false,
    avisoDeCobros: null,
  };
  const flujo = await renderToReadableStream(
    createElement(RecursosAgrupados, {
      servicioId: "servicio-de-ejemplo",
      detalle,
      acciones: ACCIONES,
      ruta: "/servicios/servicio-de-ejemplo",
      puedeEscribir: true,
      parametros: {},
    }),
  );
  await flujo.allReady;
  const html = await new Response(flujo).text();
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
}

const persona = {
  id: "uno",
  tipo: "Persona",
  detalle: "Operador de ejemplo",
  grupo: "humanos",
  cantidad: "",
  desde: "",
  hasta: "",
  escrito: {},
} as const;
const material = {
  id: "dos",
  tipo: "Material",
  detalle: "Cable de ejemplo",
  grupo: "materiales",
  cantidad: "20 metros",
  desde: "",
  hasta: "",
  escrito: {},
} as const;

describe("recursos agrupados", () => {
  test("las personas van en «Humanos» y lo demás en «Materiales», con su cantidad", async () => {
    const texto = await textoDe([persona, material]);
    const humanos = texto.indexOf("Humanos");
    const materiales = texto.indexOf("Materiales");
    expect(humanos).toBeGreaterThan(-1);
    expect(materiales).toBeGreaterThan(humanos);
    expect(texto.slice(humanos, materiales)).toContain("Operador de ejemplo");
    expect(texto.slice(materiales)).toContain(
      "Cable de ejemplo Cantidad 20 metros",
    );
  });

  test("un grupo sin recursos no se muestra", async () => {
    const texto = await textoDe([persona]);
    expect(texto).toContain("Humanos");
    expect(texto).not.toContain("Materiales");
  });
});
