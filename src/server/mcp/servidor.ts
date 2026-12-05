/**
 * El servidor MCP (O5, DISENO_CONECTOR_MCP §3): publica como herramientas las
 * operaciones del registro que NO usan la IA del sistema (§5 bis) y, en esta
 * etapa, solo las de lectura. Sin estado: cada pedido arma su servidor con el
 * `Llamador` de quien llama (usuario y rol leídos en ese pedido).
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { identificadorDesde } from "../../dominio/compartido/identificador.ts";
import type { Rol } from "../../puertos/repositorios/usuarios.ts";
import { ejecutarOperacion } from "../operaciones/ejecutar.ts";
import type { Llamador, Operacion } from "../operaciones/operacion.ts";

export const LLAMADAS_POR_MINUTO = 120;

/** Lo que el MCP publica: nada que use la IA del sistema, y por ahora solo lecturas. */
export function operacionesPublicadas(
  operaciones: readonly Operacion[],
): readonly Operacion[] {
  return operaciones.filter((op) => !op.usaIa && op.tipo === "lectura");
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
  readonly ok: boolean;
  readonly codigo: string | null;
  readonly duracionMs: number;
};

export type ContextoMcp = {
  readonly operaciones: readonly Operacion[];
  readonly usuarioId: string;
  readonly rol: Rol;
  readonly permitida: (usuarioId: string, ahora: number) => boolean;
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

export function crearServidorMcp(contexto: ContextoMcp): Server {
  const publicadas = operacionesPublicadas(contexto.operaciones);
  const porHerramienta = new Map(
    publicadas.map((op) => [nombreDeHerramienta(op.nombre), op]),
  );
  const llamador: Llamador = {
    actor: {
      tipo: "persona",
      usuarioId: identificadorDesde<"Usuario">(contexto.usuarioId),
    },
    rol: contexto.rol,
  };
  const servidor = new Server(
    { name: "seism-gestion", version: "1.0.0" },
    { capabilities: { tools: {} } },
  );
  servidor.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: publicadas.map((op) => ({
      name: nombreDeHerramienta(op.nombre),
      description: op.descripcion,
      inputSchema: z.toJSONSchema(op.entrada, {
        io: "input",
        unrepresentable: "any",
      }) as { type: "object"; [clave: string]: unknown },
      annotations: { readOnlyHint: true },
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
        ok: false,
        codigo: "LIMITE",
        duracionMs: 0,
      });
      return error(
        "LIMITE",
        `Demasiadas llamadas: el máximo es ${LLAMADAS_POR_MINUTO} por minuto. Esperá un momento y volvé a intentar.`,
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
      const r = await ejecutarOperacion(
        op,
        llamador,
        pedido.params.arguments ?? {},
      );
      if (r.ok) {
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
      ok: codigo === null,
      codigo,
      duracionMs: Date.now() - inicio,
    });
    return respuesta;
  });
  return servidor;
}
