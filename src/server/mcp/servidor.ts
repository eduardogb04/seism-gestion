/**
 * El servidor MCP (O5/O8, DISENO_CONECTOR_MCP §3): publica como herramientas
 * las operaciones del registro que NO usan la IA del sistema (§5 bis):
 * lecturas, escrituras y destructivas, con las anotaciones MCP para que el
 * cliente de IA le pida el OK a la persona. Sin estado: cada pedido arma su servidor con el
 * `Llamador` de quien llama (usuario y rol leídos en ese pedido).
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { ArchivoSubido } from "../../casos-uso/documentos/documentos.ts";
import {
  codigoDeError,
  pantallaDeCodigo,
} from "../../casos-uso/sesion/errores.ts";
import { identificadorDesde } from "../../dominio/compartido/identificador.ts";
import type { Rol } from "../../puertos/repositorios/usuarios.ts";
import {
  ejecutarOperacion,
  type ResultadoDeOperacion,
} from "../operaciones/ejecutar.ts";
import type {
  ArchivosPorFila,
  Llamador,
  Operacion,
} from "../operaciones/operacion.ts";

export const LLAMADAS_POR_MINUTO = 120;
export const ESCRITURAS_POR_MINUTO = 30;

/** Lo que el MCP publica: todo lo que no use la IA del sistema (§5 bis). */
export function operacionesPublicadas(
  operaciones: readonly Operacion[],
): readonly Operacion[] {
  return operaciones.filter((op) => !op.usaIa);
}

/** Lo que el cliente de IA lee para decidir si le pide el OK a la persona (§5 ter). */
export function anotacionesDe(op: Operacion) {
  return op.tipo === "lectura"
    ? { readOnlyHint: true }
    : { readOnlyHint: false, destructiveHint: op.tipo === "destructiva" };
}

/** Lo que el cliente de IA lee al conectarse: cómo cargar un comprobante con su archivo. */
export const INSTRUCCIONES_DEL_SERVIDOR =
  "Cuando la persona te pase la foto o el PDF de un comprobante (factura, tique, nota de crédito o débito) para cargarlo como egreso: antes de crear el egreso, pedí `documentos__pedir_subida` con el nombre y el tamaño del archivo. Si podés mandar el archivo con un PUT a `url`, hacelo; si no (Claude.ai, ChatGPT), mostrale a la persona `urlParaPersonas` para que lo suba ahí, y consultá `documentos__estado_de_subida` hasta que figure «recibida». Después creá el egreso con `egresos__crear` y ese `subidaId`, con el detalle fiscal completo (tipo, punto de venta, número y líneas del desglose).";

export const FRASE_DE_ARCHIVOS =
  "Para adjuntar un archivo, pedí primero `documentos__pedir_subida` y pasá acá el `subidaId`.";

const DESCRIPCION_DE_SUBIDA_ID =
  "Id de la subida (de documentos__pedir_subida) con el archivo ya recibido.";
const DESCRIPCION_DE_SUBIDAS_POR_FILA =
  "Un archivo por fila de la lista: la clave es la posición de la fila (empezando en 0) y el valor, el subidaId de su archivo.";

/** La descripción fija de la herramienta: la de la operación y, si recibe archivos, la frase de las subidas. */
export function descripcionPublicada(op: Operacion): string {
  return (op.adjunto ?? "no") === "no" && op.adjuntosPorFila !== true
    ? op.descripcion
    : `${op.descripcion} ${FRASE_DE_ARCHIVOS}`;
}

/** El esquema JSON de la entrada; la capa MCP le suma las subidas sin tocar la entrada de la operación. */
export function esquemaPublicado(op: Operacion) {
  const esquema = z.toJSONSchema(op.entrada, {
    io: "input",
    unrepresentable: "any",
  }) as {
    type: "object";
    properties?: Record<string, unknown>;
    required?: string[];
    [clave: string]: unknown;
  };
  const uso = op.adjunto ?? "no";
  if (uso === "no" && op.adjuntosPorFila !== true) {
    return esquema;
  }
  const properties = { ...(esquema.properties ?? {}) };
  let required = esquema.required;
  if (uso !== "no") {
    properties.subidaId = {
      type: "string",
      format: "uuid",
      description: DESCRIPCION_DE_SUBIDA_ID,
    };
    if (uso === "obligatorio") {
      required = [...(required ?? []), "subidaId"];
    }
  }
  if (op.adjuntosPorFila === true) {
    properties.subidasPorFila = {
      type: "object",
      additionalProperties: { type: "string", format: "uuid" },
      description: DESCRIPCION_DE_SUBIDAS_POR_FILA,
    };
  }
  return { ...esquema, properties, ...(required ? { required } : {}) };
}

const ESQUEMA_DE_SUBIDAS = z
  .object({
    subidaId: z.uuid().optional(),
    subidasPorFila: z
      .record(z.string().regex(/^\d{1,3}$/), z.uuid())
      .optional(),
  })
  .strict();

/** El texto del cliente OAuth se vuelve parte de «vía …» en pantalla: sin saltos ni caracteres de control, hasta 60. */
export function viaDeCliente(nombre: string): string {
  const limpio = nombre
    // biome-ignore lint/suspicious/noControlCharactersInRegex: justamente se sacan
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ")
    .trim()
    .slice(0, 60);
  return `mcp:${limpio === "" ? "IA" : limpio}`;
}

export const nombreDeHerramienta = (nombreDeOperacion: string): string =>
  nombreDeOperacion.replace(".", "__");

/** Ventana deslizante de un minuto por usuario, en memoria. `true` = puede llamar. */
export function crearLimiteDeLlamadas(
  maximo = LLAMADAS_POR_MINUTO,
): (usuarioId: string, ahora: number) => boolean {
  const porUsuario = new Map<string, number[]>();
  return (usuarioId, ahora) => {
    const vigentes = (porUsuario.get(usuarioId) ?? []).filter(
      (t) => t > ahora - 60_000,
    );
    const puede = vigentes.length < maximo;
    if (puede) {
      vigentes.push(ahora);
    }
    porUsuario.set(usuarioId, vigentes);
    return puede;
  };
}

export type RegistroDeLlamada = {
  readonly operacion: string;
  readonly tipo: Operacion["tipo"];
  readonly ok: boolean;
  readonly codigo: string | null;
  readonly duracionMs: number;
};

/** Las subidas de O4 vistas desde el MCP: leer sin marcar, y marcar solo si la operación salió bien. */
export type SubidasMcp = {
  leer(llamador: Llamador, subidaId: string): Promise<ArchivoSubido>;
  marcarUsada(subidaId: string): Promise<void>;
};

export type ContextoMcp = {
  readonly operaciones: readonly Operacion[];
  readonly usuarioId: string;
  readonly rol: Rol;
  /** Origen de lo que se escriba: `mcp:<cliente>`. Lo pone `/api/mcp`, nunca la entrada. */
  readonly via?: string;
  readonly permitida: (usuarioId: string, ahora: number) => boolean;
  /** Tope extra para escrituras y destructivas (30 por minuto). */
  readonly permitidaEscritura?: (usuarioId: string, ahora: number) => boolean;
  readonly subidas?: SubidasMcp;
  readonly registrar: (llamada: RegistroDeLlamada) => Promise<void>;
};

function jsonPlano(valor: unknown): string {
  return JSON.stringify(valor, (_clave, v: unknown) =>
    typeof v === "bigint" ? v.toString() : v,
  );
}

function error(codigo: string, mensaje: string) {
  const cuerpo = { ok: false, codigo, mensaje };
  return {
    isError: true,
    content: [{ type: "text" as const, text: jsonPlano(cuerpo) }],
    structuredContent: cuerpo,
  };
}

type Previo =
  | {
      readonly ok: true;
      readonly entrada: Record<string, unknown>;
      readonly adjunto: ArchivoSubido | null;
      readonly porFila: ArchivosPorFila;
      readonly usadas: readonly string[];
    }
  | { readonly ok: false; readonly fallo: ResultadoDeOperacion<never> };

const rechazoDeEntrada = (mensaje: string): Previo => ({
  ok: false,
  fallo: {
    ok: false,
    codigo: "ENTRADA",
    mensaje: "Revisá los datos.",
    errores: { subidaId: mensaje },
  },
});

/**
 * Saca de los argumentos lo que es de la capa MCP (`subidaId`, `subidasPorFila`),
 * solo si la operación recibe archivos, y lee esas subidas SIN gastarlas. Lo demás
 * va tal cual a la entrada estricta de la operación, que rechaza todo campo de
 * más. Una subida ajena e inexistente da el mismo error (no revela si existe).
 */
async function resolverArchivos(
  op: Operacion,
  llamador: Llamador,
  argumentos: Record<string, unknown>,
  subidas: SubidasMcp | undefined,
): Promise<Previo> {
  const conArchivo = (op.adjunto ?? "no") !== "no";
  const conFilas = op.adjuntosPorFila === true;
  const resto = { ...argumentos };
  const propias: Record<string, unknown> = {};
  for (const [clave, habilitada] of [
    ["subidaId", conArchivo],
    ["subidasPorFila", conFilas],
  ] as const) {
    if (habilitada && clave in resto) {
      propias[clave] = resto[clave];
      delete resto[clave];
    }
  }
  const leidas = ESQUEMA_DE_SUBIDAS.safeParse(propias);
  if (!leidas.success) {
    return rechazoDeEntrada("Tiene que ser el id de una subida.");
  }
  const { subidaId, subidasPorFila } = leidas.data;
  const porFila: Record<number, ArchivoSubido> = {};
  const usadas: string[] = [];
  let adjunto: ArchivoSubido | null = null;
  try {
    if (subidaId !== undefined || subidasPorFila !== undefined) {
      if (subidas === undefined) {
        throw new Error("sin subidas");
      }
      if (subidaId !== undefined) {
        adjunto = await subidas.leer(llamador, subidaId);
        usadas.push(subidaId);
      }
      for (const [fila, id] of Object.entries(subidasPorFila ?? {})) {
        porFila[Number(fila)] = await subidas.leer(llamador, id);
        usadas.push(id);
      }
    }
  } catch (falla) {
    const codigo = codigoDeError(falla);
    if (codigo === null) {
      throw falla;
    }
    return {
      ok: false,
      fallo: { ok: false, codigo, mensaje: pantallaDeCodigo(codigo).mensaje },
    };
  }
  return { ok: true, entrada: resto, adjunto, porFila, usadas };
}

export function crearServidorMcp(contexto: ContextoMcp): Server {
  const publicadas = operacionesPublicadas(contexto.operaciones);
  const porHerramienta = new Map(
    publicadas.map((op) => [nombreDeHerramienta(op.nombre), op]),
  );
  const llamador: Llamador = {
    actor: {
      tipo: "persona",
      usuarioId: identificadorDesde<"Usuario">(contexto.usuarioId),
      ...(contexto.via === undefined ? {} : { via: contexto.via }),
    },
    rol: contexto.rol,
  };
  const servidor = new Server(
    { name: "seism-gestion", version: "1.0.0" },
    { capabilities: { tools: {} }, instructions: INSTRUCCIONES_DEL_SERVIDOR },
  );
  servidor.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: publicadas.map((op) => ({
      name: nombreDeHerramienta(op.nombre),
      description: descripcionPublicada(op),
      inputSchema: esquemaPublicado(op),
      annotations: anotacionesDe(op),
    })),
  }));
  servidor.setRequestHandler(CallToolRequestSchema, async (pedido) => {
    const op = porHerramienta.get(pedido.params.name);
    if (op === undefined) {
      return error("NO_EXISTE", "Esa herramienta no existe.");
    }
    const inicio = Date.now();
    if (!contexto.permitida(contexto.usuarioId, inicio)) {
      await contexto.registrar({
        operacion: op.nombre,
        tipo: op.tipo,
        ok: false,
        codigo: "LIMITE",
        duracionMs: 0,
      });
      return error(
        "LIMITE",
        `Demasiadas llamadas: el máximo es ${LLAMADAS_POR_MINUTO} por minuto. Esperá un momento y volvé a intentar.`,
      );
    }
    if (
      op.tipo !== "lectura" &&
      contexto.permitidaEscritura?.(contexto.usuarioId, inicio) === false
    ) {
      await contexto.registrar({
        operacion: op.nombre,
        tipo: op.tipo,
        ok: false,
        codigo: "LIMITE",
        duracionMs: 0,
      });
      return error(
        "LIMITE",
        `Demasiados cambios seguidos: el máximo es ${ESCRITURAS_POR_MINUTO} escrituras por minuto. Esperá un momento y volvé a intentar.`,
      );
    }
    let respuesta:
      | ReturnType<typeof error>
      | {
          content: { type: "text"; text: string }[];
          structuredContent: Record<string, unknown>;
        };
    let codigo: string | null = null;
    try {
      const previo = await resolverArchivos(
        op,
        llamador,
        pedido.params.arguments ?? {},
        contexto.subidas,
      );
      const r = previo.ok
        ? await ejecutarOperacion(
            op,
            llamador,
            previo.entrada,
            previo.adjunto,
            previo.porFila,
          )
        : previo.fallo;
      const usadas = previo.ok ? previo.usadas : [];
      if (r.ok) {
        // Solo con la operación hecha se gasta el archivo; si falló, espera hasta vencer.
        await Promise.all(
          usadas.map((id) => contexto.subidas?.marcarUsada(id)),
        ).catch(() => undefined);
        const valor = r.valor;
        const plano: Record<string, unknown> =
          typeof valor === "object" && valor !== null && !Array.isArray(valor)
            ? (valor as Record<string, unknown>)
            : { resultado: valor };
        respuesta = {
          content: [{ type: "text", text: jsonPlano(valor) }],
          structuredContent: JSON.parse(jsonPlano(plano)) as Record<
            string,
            unknown
          >,
        };
      } else {
        codigo = r.codigo;
        const cuerpo = {
          ok: false,
          codigo: r.codigo,
          mensaje: r.mensaje,
          ...(r.errores === undefined ? {} : { errores: r.errores }),
        };
        respuesta = {
          isError: true,
          content: [{ type: "text", text: jsonPlano(cuerpo) }],
          structuredContent: cuerpo,
        };
      }
    } catch {
      codigo = "INTERNO";
      respuesta = error("INTERNO", "No se pudo completar la operación.");
    }
    await contexto.registrar({
      operacion: op.nombre,
      tipo: op.tipo,
      ok: codigo === null,
      codigo,
      duracionMs: Date.now() - inicio,
    });
    return respuesta;
  });
  return servidor;
}
