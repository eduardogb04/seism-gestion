/**
 * F0-33: verificación mecánica de que toda escritura de `src/casos-uso/**`
 * recibe un `Actor` en la primera posición (regla de `AGENTS.md`, *Cómo se
 * agrega un caso de uso que escribe*).
 *
 * "Escritura" es toda función exportada, y todo miembro de un `type` o
 * `interface` exportado, cuyo nombre empieza con `crear`, `guardar`, `dar`,
 * `revocar`, `cambiar`, `marcar` o `registrar`. En este repo los casos de uso
 * son **métodos** de un objeto que arma una fábrica (`CasosUsoUsuarios`), así
 * que mirar solo las funciones sueltas no vería ninguno de verdad: por eso se
 * miran también los miembros de los tipos.
 *
 * Es sintáctico (`ts.createSourceFile`, sin type checker): no suma tiempo al
 * nivel dominio. Complementa a `escrituras-exigen-actor.test.ts`, que prueba
 * con el compilador que llamar sin actor no compila.
 */

import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  escriturasBajo,
  type FirmaDeEscritura,
  firmasDeEscritura,
  recibeActorPrimero,
} from "../_arnes/firmas-de-escritura.ts";

const RAIZ = path.resolve(import.meta.dirname, "../../..");

/**
 * Lo que empieza con un verbo de escritura y **no** escribe. Cada una, con su
 * porqué. Una entrada que ya no coincide con nada falla el test: la lista no
 * puede quedar vieja.
 */
const NO_ESCRIBEN: Readonly<Record<string, string>> = {
  crearCasosUsoUsuarios:
    "fábrica: arma el objeto de casos de uso con sus dependencias, no escribe nada",
  crearCasosUsoSesion:
    "fábrica: arma el objeto de casos de uso de sesión con sus dependencias, no escribe nada",
  crearCasosUsoAbm:
    "fábrica (F1-03): arma los casos de uso del molde de ABM con sus dependencias, no escribe nada",
  crearCasosUsoClientesDeGrupo:
    "fábrica (F3-09): arma los casos de uso de los clientes de un grupo con sus dependencias, no escribe nada",
  crearCasosUsoDetalleFiscal:
    "fábrica (B1): arma los casos de uso del detalle fiscal de los egresos con sus dependencias, no escribe nada",
  crearCasosUsoPagos:
    "fábrica (F2-09): arma los casos de uso de pagos de egresos con sus dependencias, no escribe nada",
  crearCasosUsoServicios:
    "fábrica (F2-04): arma los casos de uso de servicios con sus dependencias, no escribe nada",
  crearCasosUsoCotizaciones:
    "fábrica (F2-05): arma los casos de uso de cotizaciones con sus dependencias, no escribe nada",
  crearCasosUsoDocumentosDeAlcance:
    "fábrica (F5-01): arma los casos de uso de los documentos de alcance con sus dependencias, no escribe nada",
  crearCasosUsoOrdenesDeCompra:
    "fábrica (F2-06): arma los casos de uso de órdenes de compra con sus dependencias, no escribe nada",
  crearCasosUsoFacturas:
    "fábrica (F2-06): arma los casos de uso de facturas con sus dependencias, no escribe nada",
  crearCasosUsoAjustes:
    "fábrica (F6-03): arma los casos de uso de las notas de crédito y de débito y la factura adicional, no escribe nada",
  crearCasosUsoAjustesDeFacturacion:
    "fábrica (R5): arma los casos de uso de los ajustes de facturación propuestos con sus dependencias, no escribe nada",
  crearCasosUsoCamionesDelServicio:
    "fábrica (R11): arma los casos de uso de los camiones del cliente de un servicio con sus dependencias, no escribe nada",
  crearCasosUsoInspecciones:
    "fábrica (R11): arma los casos de uso de las inspecciones de camiones con sus dependencias, no escribe nada",
  crearCasosUsoRecordatorios:
    "fábrica (R15): arma los casos de uso de los recordatorios y reuniones con sus dependencias, no escribe nada",
  crearCasosUsoCobros:
    "fábrica (F2-07): arma los casos de uso de cobros con sus dependencias, no escribe nada",
  crearCasosUsoSucesos:
    "fábrica (F3-01): arma los casos de uso del registro de sucesos con sus dependencias, no escribe nada",
  crearCasosUsoFacturacion:
    "fábrica (F3-03): arma los casos de uso de la modalidad de facturación y la cuota con sus dependencias, no escribe nada",
  crearCasosUsoPlanificacion:
    "fábrica (F3-02): arma los casos de uso de la planificación de un servicio con sus dependencias, no escribe nada",
  crearCasosUsoVencimientos:
    "fábrica (F4-02): arma los casos de uso de los vencimientos de un servicio con sus dependencias, no escribe nada",
  crearCasosUsoTablero:
    "fábrica (F2-10): arma el tablero y sus listados con sus dependencias; solo lee",
  crearCasosUsoCalendario:
    "fábrica (F4-04): arma el calendario con sus dependencias; solo lee",
  crearCasosUsoEgresosDeServicio:
    "fábrica (F2-08): arma la consulta de los egresos de un servicio con sus dependencias, no escribe nada",
  crearCasosUsoDocumentos:
    "fábrica (F2-05): arma los casos de uso de documentos con sus dependencias, no escribe nada",
  crearInterpretar:
    "fábrica (F0-28): arma `interpretar` con sus dependencias, no escribe nada",
  crearConversar:
    "fábrica (A2): arma `conversar` con sus dependencias, no escribe nada",
  crearAsistente:
    "fábrica (A2): arma el asistente con sus dependencias; la persona entra por cada operación",
};

function descripcion(firma: FirmaDeEscritura): string {
  return `${firma.archivo}: ${firma.nombre}(${firma.primerParametro ?? "sin parámetros"} ...)`;
}

const ESCRITURAS = escriturasBajo(RAIZ, "src/casos-uso");
const A_REVISAR = ESCRITURAS.filter((firma) => !(firma.nombre in NO_ESCRIBEN));

describe("las escrituras de src/casos-uso reciben Actor primero", () => {
  test("encuentra escrituras (un glob roto no da verde vacío)", () => {
    expect(A_REVISAR.length).toBeGreaterThan(0);
  });

  test("ve los métodos de CasosUsoUsuarios, no solo funciones sueltas", () => {
    const nombres = A_REVISAR.map((firma) => firma.nombre);

    expect(nombres).toEqual(
      expect.arrayContaining([
        "darDeAlta",
        "revocar",
        "cambiarRol",
        "crear",
        "guardar",
        "marcarEliminado",
      ]),
    );
  });

  test("ninguna escritura queda sin Actor en la primera posición", () => {
    const sinActor = A_REVISAR.filter((firma) => !recibeActorPrimero(firma));

    expect(sinActor.map(descripcion)).toEqual([]);
  });

  test("cada excepción de la lista existe (no queda una vieja)", () => {
    const encontrados = new Set(ESCRITURAS.map((firma) => firma.nombre));

    expect(
      Object.keys(NO_ESCRIBEN).filter((nombre) => !encontrados.has(nombre)),
    ).toEqual([]);
  });
});

describe("el detector de firmas (sobre código en memoria)", () => {
  function sinActor(codigo: string): string[] {
    return firmasDeEscritura("en-memoria.ts", codigo)
      .filter((firma) => !recibeActorPrimero(firma))
      .map((firma) => firma.nombre);
  }

  test("una función exportada sin actor es rechazada", () => {
    expect(sinActor("export function guardarAlgo(x: string): void {}")).toEqual(
      ["guardarAlgo"],
    );
  });

  test("una función exportada con Actor primero es aceptada", () => {
    expect(
      sinActor("export function guardarAlgo(actor: Actor, x: string): void {}"),
    ).toEqual([]);
  });

  test("una función asíncrona y una flecha exportadas también se miran", () => {
    expect(
      sinActor(`
        export async function registrarUno(x: string): Promise<void> {}
        export const cambiarOtro = (x: string): void => {};
      `),
    ).toEqual(["registrarUno", "cambiarOtro"]);
  });

  test("un miembro de un type exportado sin actor es rechazado", () => {
    expect(
      sinActor(`
        export type Casos = {
          crearAlgo(x: string): Promise<void>;
          marcarAlgo: (x: string) => Promise<void>;
          darAlgo(actor: Actor, x: string): Promise<void>;
        };
      `),
    ).toEqual(["crearAlgo", "marcarAlgo"]);
  });

  test("un miembro de una interface exportada, y uno anidado, se miran", () => {
    expect(
      sinActor(`
        export interface Casos {
          revocar(x: string): void;
          grupo: { cambiarRol(x: string): void };
        }
      `),
    ).toEqual(["revocar", "cambiarRol"]);
  });

  test("un Actor que no está primero es rechazado", () => {
    expect(
      sinActor("export function guardarAlgo(x: string, actor: Actor): void {}"),
    ).toEqual(["guardarAlgo"]);
  });

  test("sin parámetros es rechazado", () => {
    expect(sinActor("export function registrarAlgo(): void {}")).toEqual([
      "registrarAlgo",
    ]);
  });

  test("lo que no empieza con un verbo de escritura, o no se exporta, no cuenta", () => {
    expect(
      sinActor(`
        export function listar(x: string): void {}
        export function creado(x: string): void {}
        export function darse(x: string): void {}
        function guardarInterno(x: string): void {}
        type Interno = { crearAlgo(x: string): void };
      `),
    ).toEqual([]);
  });

  test("el verbo tiene que terminar ahí o seguir con mayúscula", () => {
    expect(sinActor("export function dar(x: string): void {}")).toEqual([
      "dar",
    ]);
    expect(sinActor("export function darDeAlta(x: string): void {}")).toEqual([
      "darDeAlta",
    ]);
  });
});
