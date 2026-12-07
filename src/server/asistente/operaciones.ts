/**
 * El asistente y el registro de operaciones (O9, DISENO_CONECTOR_MCP §8): el
 * asistente puede hacer lo mismo que la pantalla y el MCP, con dos
 * herramientas genéricas (`buscar_operaciones` y `usar_operacion`) en vez de
 * publicarle cada operación al modelo.
 *
 * - Una **lectura** se ejecuta sola con la persona como llamador.
 * - Una **escritura o destructiva NO se ejecuta**: se valida la entrada con el
 *   esquema strict de la operación y queda como propuesta. Solo el botón «Sí»
 *   de la persona (`ejecutarUso`) la ejecuta, con su rol del servidor.
 * - Lo que se hace queda con `via: "asistente"` en el actor.
 *
 * El filtro de lo que el asistente NO ve vive acá, en `operacionesDelAsistente`.
 */
import { identificadorDesde } from "../../dominio/compartido/identificador.ts";
import type {
  EjecucionDeAccion,
  FichaDePropuesta,
  Persona,
  UsoDeOperacion,
} from "../../puertos/asistente.ts";
import type { ValorJson } from "../../puertos/ia.ts";
import type { Rol } from "../../puertos/repositorios/usuarios.ts";
import { esquemaPublicado } from "../mcp/servidor.ts";
import { ejecutarOperacion, erroresDe } from "../operaciones/ejecutar.ts";
import type { Llamador, Operacion } from "../operaciones/operacion.ts";

export const VIA_DEL_ASISTENTE = "asistente";
export const MAXIMO_DE_RESULTADOS_DE_BUSQUEDA = 8;
const MAXIMO_DE_CARACTERES_DE_UNA_LECTURA = 12_000;
const MAXIMO_DE_LINEAS_DE_LA_FICHA = 25;

/**
 * Lo que el asistente nunca ve: lo que usa la IA del sistema (§5 bis), lo que
 * recibe archivos (el asistente no sube archivos por el registro), las subidas
 * del MCP y todo lo que sea del MCP, las conexiones de IA o los tokens (el
 * asistente no sabe que el MCP existe).
 */
const DEL_MCP_O_DE_TOKENS =
  /(^|[._])(mcp|oauth|tokens?|conexion|conexiones|subidas?|subida)([._]|$)|_subida$/;

export function excluidaDelAsistente(op: Operacion): boolean {
  return (
    op.usaIa ||
    (op.adjunto ?? "no") !== "no" ||
    op.adjuntosPorFila === true ||
    DEL_MCP_O_DE_TOKENS.test(op.nombre)
  );
}

export function operacionesDelAsistente(
  operaciones: readonly Operacion[],
): readonly Operacion[] {
  return operaciones.filter((op) => !excluidaDelAsistente(op));
}

// ------------------------------------------------------------------ búsqueda

const SIN_VALOR = new Set([
  "de",
  "del",
  "la",
  "el",
  "los",
  "las",
  "un",
  "una",
  "a",
  "en",
  "y",
  "o",
  "para",
  "por",
  "con",
  "que",
  "mi",
  "mis",
  "me",
  "se",
  "al",
  "lo",
]);

function palabras(texto: string): string[] {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length >= 2 && !SIN_VALOR.has(p));
}

/** Una palabra de la búsqueda coincide con una del texto si una empieza como la otra (singular/plural, conjugaciones cortas). */
function coincide(buscada: string, delTexto: string): boolean {
  if (buscada === delTexto) {
    return true;
  }
  const [corta, larga] =
    buscada.length <= delTexto.length
      ? [buscada, delTexto]
      : [delTexto, buscada];
  return corta.length >= 4 && larga.startsWith(corta);
}

function puntaje(op: Operacion, buscadas: readonly string[]): number {
  const delNombre = palabras(op.nombre);
  const delTexto = palabras(op.descripcion);
  let total = 0;
  for (const buscada of buscadas) {
    if (delNombre.some((p) => coincide(buscada, p))) {
      total += 3;
    } else if (delTexto.some((p) => coincide(buscada, p))) {
      total += 1;
    }
  }
  return total;
}

/** El esquema que se le muestra al modelo: el mismo que publica el MCP, sin el `$schema`. */
function esquemaParaElModelo(op: Operacion): ValorJson {
  const { $schema: _omitido, ...resto } = esquemaPublicado(op);
  return resto as ValorJson;
}

export function buscarEnElRegistro(
  operaciones: readonly Operacion[],
  texto: string,
): ValorJson {
  const buscadas = palabras(texto);
  const encontradas = operaciones
    .map((op) => ({ op, puntos: puntaje(op, buscadas) }))
    .filter(({ puntos }) => puntos > 0)
    .sort(
      (a, b) => b.puntos - a.puntos || a.op.nombre.localeCompare(b.op.nombre),
    )
    .slice(0, MAXIMO_DE_RESULTADOS_DE_BUSQUEDA);
  return encontradas.map(({ op }) => ({
    nombre: op.nombre,
    descripcion: op.descripcion,
    tipo: op.tipo,
    entrada: esquemaParaElModelo(op),
  }));
}

// -------------------------------------------------------------------- ficha

/** Los ids que la ficha muestra resueltos a su código o nombre, leídos de la base. */
export type Resolutor = {
  readonly [etiqueta in
    | "servicio"
    | "cliente"
    | "proveedor"
    | "factura"
    | "hito"]: (id: string) => Promise<string | null>;
};

const ETIQUETA_DE_ID: Readonly<Record<string, keyof Resolutor>> = {
  servicioId: "servicio",
  clienteId: "cliente",
  proveedorId: "proveedor",
  facturaId: "factura",
  hitoId: "hito",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function etiquetaDe(
  campo: string,
  esquema: Record<string, { description?: string }>,
): string {
  const descripcion = esquema[campo]?.description;
  if (descripcion !== undefined && descripcion.trim() !== "") {
    return descripcion.trim();
  }
  return campo
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .toLowerCase();
}

function formatear(valor: unknown): string | null {
  if (valor === null || valor === undefined || valor === "") {
    return null;
  }
  if (typeof valor === "boolean") {
    return valor ? "sí" : "no";
  }
  const texto = typeof valor === "string" ? valor : JSON.stringify(valor);
  return texto.length > 200 ? `${texto.slice(0, 200)}…` : texto;
}

export const AVISO_DE_DESTRUCTIVA = "No se puede deshacer desde acá";

/** La ficha de confirmación: título fijo de la operación y los campos con su etiqueta; los ids, resueltos desde la base. */
export async function fichaDeOperacion(
  op: Operacion,
  entrada: Readonly<Record<string, unknown>>,
  resolutor: Resolutor,
): Promise<
  | { readonly ok: true; readonly ficha: FichaDePropuesta }
  | { readonly ok: false; readonly motivo: string }
> {
  const esquema =
    (
      esquemaParaElModelo(op) as {
        properties?: Record<string, { description?: string }>;
      }
    ).properties ?? {};
  const lineas: string[] = [];
  for (const [campo, valor] of Object.entries(entrada)) {
    const etiquetaDeBase = ETIQUETA_DE_ID[campo];
    if (etiquetaDeBase !== undefined && typeof valor === "string") {
      const nombre = UUID.test(valor)
        ? await resolutor[etiquetaDeBase](valor)
        : null;
      if (nombre === null) {
        return {
          ok: false,
          motivo: `No existe ${etiquetaDeBase === "factura" ? "esa" : "ese"} ${etiquetaDeBase} (${campo}). No inventes ids: buscalo antes con una lectura.`,
        };
      }
      lineas.push(
        `${etiquetaDeBase[0]?.toUpperCase()}${etiquetaDeBase.slice(1)}: ${nombre}`,
      );
      continue;
    }
    const texto = formatear(valor);
    if (texto !== null) {
      lineas.push(`${etiquetaDe(campo, esquema)}: ${texto}`);
    }
  }
  const visibles = lineas.slice(0, MAXIMO_DE_LINEAS_DE_LA_FICHA);
  if (lineas.length > visibles.length) {
    visibles.push("…");
  }
  if (op.tipo === "destructiva") {
    visibles.push(AVISO_DE_DESTRUCTIVA);
  }
  return {
    ok: true,
    ficha: {
      // Solo la primera frase, hasta los dos puntos: la descripción entera es para el modelo.
      titulo: op.descripcion.split(/[.:]/)[0]?.trim() ?? op.descripcion,
      lineas: visibles,
      ...(op.tipo === "destructiva" ? { destructiva: true } : {}),
    },
  };
}

// --------------------------------------------------------------------- uso

function jsonPlano(valor: unknown): ValorJson {
  const texto = JSON.stringify(valor, (_c, v: unknown) =>
    typeof v === "bigint" ? v.toString() : v,
  );
  return texto === undefined ? null : (JSON.parse(texto) as ValorJson);
}

/**
 * Los campos de la operación en una línea («titulo (obligatorio), hora»): el
 * esquema JSON entero en un error hacía que el modelo devolviera vacío.
 */
function camposEnCorto(op: Operacion): string {
  const esquema = esquemaParaElModelo(op) as {
    properties?: Record<string, unknown>;
    required?: string[];
  };
  const obligatorios = new Set(esquema.required ?? []);
  return Object.keys(esquema.properties ?? {})
    .slice(0, 25)
    .map((campo) =>
      obligatorios.has(campo) ? `${campo} (obligatorio)` : campo,
    )
    .join(", ");
}

function motivoDe(
  mensaje: string,
  errores: Readonly<Record<string, string>> | undefined,
): string {
  const detalle = Object.entries(errores ?? {})
    .slice(0, 5)
    .map(([campo, texto]) => `${campo}: ${texto}`)
    .join("; ");
  return detalle === "" ? mensaje : `${mensaje} ${detalle}`;
}

function llamadorDe(persona: Persona): Llamador {
  return {
    actor: {
      tipo: "persona",
      usuarioId: identificadorDesde<"Usuario">(persona.usuarioId),
      via: VIA_DEL_ASISTENTE,
    },
    rol: persona.rol as Rol,
  };
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

const nombreLegible = (nombre: string): string =>
  (nombre.split(".")[1] ?? nombre).replace(/_/g, " ");

export type UsoDeOperaciones = {
  buscar(texto: string): ValorJson;
  usar(
    persona: Persona,
    nombre: string,
    entrada: unknown,
  ): Promise<UsoDeOperacion>;
  /** Lo que hace «Sí»: vuelve a validar y ejecuta con la persona como llamador. */
  ejecutar(persona: Persona, argumentos: ValorJson): Promise<EjecucionDeAccion>;
};

export function crearUsoDeOperaciones(dependencias: {
  readonly operaciones: readonly Operacion[];
  readonly resolutor: Resolutor;
}): UsoDeOperaciones {
  const visibles = operacionesDelAsistente(dependencias.operaciones);
  const porNombre = new Map(visibles.map((op) => [op.nombre, op]));
  const noExiste = {
    tipo: "error",
    motivo:
      "Esa operación no existe: buscala con buscar_operaciones y usá el nombre exacto.",
  } as const;

  return {
    buscar: (texto) => buscarEnElRegistro(visibles, texto),

    async usar(persona, nombre, entrada) {
      const op = porNombre.get(nombre);
      if (op === undefined) {
        return noExiste;
      }
      if (!esObjeto(entrada)) {
        return { tipo: "error", motivo: "La entrada tiene que ser un objeto." };
      }
      if (op.tipo === "lectura") {
        const r = await ejecutarOperacion(op, llamadorDe(persona), entrada);
        if (!r.ok) {
          return {
            tipo: "error",
            motivo: `${motivoDe(r.mensaje, r.errores)} (${r.codigo})`,
          };
        }
        const valor = jsonPlano(r.valor);
        const texto = JSON.stringify(valor);
        return {
          tipo: "dato",
          valor:
            texto.length <= MAXIMO_DE_CARACTERES_DE_UNA_LECTURA
              ? valor
              : {
                  aviso:
                    "El resultado es muy grande y se recortó: pedí algo más puntual.",
                  parcial: texto.slice(0, MAXIMO_DE_CARACTERES_DE_UNA_LECTURA),
                },
        };
      }
      // Escritura o destructiva: se valida y queda como propuesta; no se ejecuta.
      const leida = op.entrada.safeParse(entrada);
      if (!leida.success) {
        return {
          tipo: "error",
          // Con el esquema al lado, el modelo corrige solo en la vuelta siguiente.
          motivo: `${motivoDe("Revisá los datos.", erroresDe(leida.error))} Campos de ${nombre}: ${camposEnCorto(op)}. Corregí la entrada y volvé a llamar a usar_operacion sin preguntarle a la persona.`,
        };
      }
      const ficha = await fichaDeOperacion(op, entrada, dependencias.resolutor);
      if (!ficha.ok) {
        return { tipo: "error", motivo: ficha.motivo };
      }
      return {
        tipo: "propuesta",
        ficha: ficha.ficha,
        argumentos: { nombre, entrada: jsonPlano(entrada) },
      };
    },

    async ejecutar(persona, argumentos) {
      const { nombre, entrada } = esObjeto(argumentos)
        ? argumentos
        : { nombre: undefined, entrada: undefined };
      const op = typeof nombre === "string" ? porNombre.get(nombre) : undefined;
      if (op === undefined || op.tipo === "lectura") {
        return { ok: false, mensaje: "Esa operación ya no está disponible." };
      }
      const r = await ejecutarOperacion(op, llamadorDe(persona), entrada);
      return r.ok
        ? {
            ok: true,
            mensaje: `Quedó hecho: ${nombreLegible(op.nombre)}.`,
            enlace: null,
          }
        : {
            ok: false,
            mensaje: `${motivoDe(r.mensaje, r.errores)} (${r.codigo})`,
          };
    },
  };
}
