import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { operacionesDelAsistente } from "../../src/server/asistente/operaciones.ts";
import {
  crearGastosBancariosDelMes,
  verGastosBancariosDelMes,
} from "../../src/server/operaciones/bancos.ts";
import { verProyeccion } from "../../src/server/operaciones/proyeccion.ts";
import {
  OPERACIONES,
  operacionPorNombre,
} from "../../src/server/operaciones/registro.ts";

/** Migrados al registro: cada acción exportada llama a `ejecutarDesdePantalla(` (o a `ejecutarConArchivoDesdePantalla(`). */
const MIGRADOS = [
  "src/app/configuracion/usuarios/acciones.ts",
  "src/app/calendario/acciones.ts",
  "src/app/cheques/acciones.ts",
  "src/app/configuracion/conexiones-ia/acciones-de-calendario.ts",
  "src/app/catalogo/_abm/acciones.ts",
  "src/app/catalogo/cuentas/[id]/acciones.ts",
  "src/app/catalogo/camiones/[id]/acciones.ts",
  "src/app/catalogo/grupos/acciones.ts",
  "src/app/configuracion/avisos-por-mail/acciones.ts",
  "src/app/configuracion/ia/acciones.ts",
  "src/app/configuracion/impuestos/acciones.ts",
  "src/app/configuracion/impuestos/obligaciones/acciones.ts",
  "src/app/impuestos/acciones.ts",
  "src/app/impuestos/obligaciones/acciones.ts",
  "src/app/egresos/acciones.ts",
  "src/app/reportes/acciones.ts",
  "src/app/sueldos/acciones.ts",
  "src/app/servicios/[id]/acciones-de-camiones.ts",
  "src/app/servicios/acciones.ts",
];

/** Fuera del registro a propósito. */
const EXCLUIDOS = [
  // Preferencias de la pantalla de quien mira (tema, vista): no es una operación del negocio.
  "src/app/_ui/acciones-de-preferencias.ts",
  // IA del sistema: nunca se publica por MCP (DISENO_CONECTOR_MCP §5 bis).
  "src/app/asistente/acciones.ts",
  "src/app/ia/acciones.ts",
  // Credenciales del conector de IA (O5): conectar y desconectar no son pasos del negocio ni se publican por MCP.
  "src/app/oauth/autorizar/acciones.ts",
  "src/app/configuracion/conexiones-ia/acciones.ts",
];

/** Todavía sin migrar (próximas tandas). Un archivo nuevo tiene que entrar en una lista. */
const PENDIENTES: string[] = [];

it("publica la consulta y el alta de gastos bancarios del mes", () => {
  expect(operacionPorNombre("bancos.ver_gastos_bancarios_del_mes")).toBe(
    verGastosBancariosDelMes,
  );
  expect(operacionPorNombre("bancos.crear_gastos_bancarios_del_mes")).toBe(
    crearGastosBancariosDelMes,
  );
  expect(verGastosBancariosDelMes).toMatchObject({
    tipo: "lectura",
    usaIa: false,
  });
  expect(crearGastosBancariosDelMes).toMatchObject({
    tipo: "escritura",
    usaIa: false,
  });
});

it("publica las operaciones de cheques y la conciliación entre líneas", () => {
  expect(operacionPorNombre("cheques.listar")).toMatchObject({
    tipo: "lectura",
    usaIa: false,
  });
  for (const nombre of [
    "cheques.depositar",
    "cheques.marcar_rechazado",
    "bancos.anular_entre_si",
  ]) {
    expect(operacionPorNombre(nombre)).toMatchObject({
      tipo: "escritura",
      usaIa: false,
    });
  }
});

function recorrer(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(carpeta, entrada.name).replaceAll("\\", "/");
    return entrada.isDirectory() ? recorrer(ruta) : [ruta];
  });
}

const DE_SERVIDOR = recorrer("src/app")
  .filter((ruta) => /\/acciones[^/]*\.tsx?$/.test(ruta))
  .filter((ruta) =>
    /^\s*(\/\*[\s\S]*?\*\/|\/\/.*|\s)*["']use server["']/.test(
      readFileSync(ruta, "utf8"),
    ),
  );

it("todo archivo de acciones de servidor está en alguna lista", () => {
  const conocidos = new Set([...MIGRADOS, ...EXCLUIDOS, ...PENDIENTES]);
  expect(DE_SERVIDOR.filter((ruta) => !conocidos.has(ruta))).toEqual([]);
  expect([...conocidos].filter((ruta) => !DE_SERVIDOR.includes(ruta))).toEqual(
    [],
  );
});

for (const archivo of MIGRADOS) {
  it(`${archivo}: cada acción pasa por el registro`, () => {
    const acciones = [
      ...readFileSync(archivo, "utf8").matchAll(
        /^export async function (\w+)[\s\S]*?^\}/gm,
      ),
    ];
    expect(acciones.length).toBeGreaterThan(0);
    for (const [cuerpo, nombre] of acciones) {
      // Con o sin el archivo del formulario: las dos corren la operación del registro.
      expect(cuerpo, nombre).toMatch(/ejecutar(ConArchivo)?DesdePantalla\(/);
    }
  });
}

it("publica Proyección para MCP y el asistente como lectura con selector de moneda", () => {
  expect(operacionPorNombre("proyeccion.ver")).toBe(verProyeccion);
  expect(verProyeccion).toMatchObject({ tipo: "lectura", usaIa: false });
  expect(operacionesDelAsistente(OPERACIONES)).toContain(verProyeccion);
  expect(verProyeccion.entrada.parse({})).toEqual({ moneda: "ARS" });
  expect(verProyeccion.entrada.parse({ moneda: "USD" })).toEqual({
    moneda: "USD",
  });
  expect(verProyeccion.entrada.safeParse({ moneda: "EUR" }).success).toBe(
    false,
  );
});

it("egresos.crear y egresos.guardar_detalle_fiscal aceptan las líneas del desglose con los conceptos del sistema", () => {
  for (const nombre of ["egresos.crear", "egresos.guardar_detalle_fiscal"]) {
    const { entrada } = operacionPorNombre(nombre) ?? {};
    expect(entrada, nombre).toBeDefined();
    const conLineas = (concepto: string) =>
      entrada?.safeParse({
        ...(nombre === "egresos.crear" ? {} : { egresoId: "x" }),
        lineas: [{ concepto, importe: "1.000,00" }, {}],
      }).success;
    expect(conLineas("neto_5"), nombre).toBe(true);
    expect(conLineas("iva_25"), nombre).toBe(true);
    expect(conLineas("neto_19"), nombre).toBe(false);
  }
});
