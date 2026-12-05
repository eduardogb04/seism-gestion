/**
 * La parte pura de `datos.consultar` y `datos.exportar` (O7): valida el pedido
 * contra la lista cerrada del diccionario y lo deja normalizado. Campo,
 * operador y orden que no estén en el diccionario se rechazan con `ENTRADA`;
 * nunca llegan a la base.
 */

import { z } from "zod";
import type { Rol } from "../../puertos/repositorios/usuarios.ts";
import { RechazoPorCampos } from "../operaciones/operacion.ts";
import {
  type CampoDelDiccionario,
  ENTIDADES,
  type EntidadDelDiccionario,
  entidadesPara,
  OPERADORES,
  OPERADORES_POR_TIPO,
  type Operador,
} from "./diccionario.ts";

export const POR_PAGINA_MAXIMO = 500;
export const FILAS_DE_EXPORTACION_MAXIMO = 50_000;

const VALOR = z.union([
  z.string().max(200),
  z.number().finite(),
  z.boolean(),
  z
    .array(z.union([z.string().max(200), z.number().finite()]))
    .min(1)
    .max(100),
]);

export const ESQUEMA_DE_FILTRO = z
  .object({
    campo: z.string().max(60),
    operador: z.enum(OPERADORES as [Operador, ...Operador[]]),
    valor: VALOR,
  })
  .strict();

export const ESQUEMA_DE_ORDEN = z
  .object({
    campo: z.string().max(60),
    sentido: z.enum(["asc", "desc"]).default("asc"),
  })
  .strict();

const NOMBRES_DE_ENTIDAD = ENTIDADES.map((e) => e.nombre) as [
  string,
  ...string[],
];

/** El pedido de detalle, sin paginar: lo que comparten `consultar` y `exportar`. */
export const CAMPOS_DE_CONSULTA = {
  entidad: z.enum(NOMBRES_DE_ENTIDAD),
  campos: z.array(z.string().max(60)).max(60).optional(),
  filtros: z.array(ESQUEMA_DE_FILTRO).max(20).optional(),
  orden: ESQUEMA_DE_ORDEN.optional(),
};

export const ESQUEMA_DE_CONSULTA = z
  .object({
    ...CAMPOS_DE_CONSULTA,
    pagina: z.number().int().min(1).max(100_000).optional(),
    porPagina: z.number().int().min(1).max(POR_PAGINA_MAXIMO).optional(),
  })
  .strict();

export type PedidoDeConsulta = {
  readonly entidad: string;
  readonly campos?: readonly string[] | undefined;
  readonly filtros?:
    | readonly {
        readonly campo: string;
        readonly operador: Operador;
        readonly valor:
          | string
          | number
          | boolean
          | readonly (string | number)[];
      }[]
    | undefined;
  readonly orden?:
    | { readonly campo: string; readonly sentido: "asc" | "desc" }
    | undefined;
};

export type ValorDeFiltro = string | number | boolean | Date;

export type FiltroValidado = {
  readonly campo: CampoDelDiccionario;
  readonly operador: Operador;
  /** Para `en`, la lista; para el resto, un solo valor. Las fechas ya como `Date`. */
  readonly valor: ValorDeFiltro | readonly ValorDeFiltro[];
};

export type ConsultaValidada = {
  readonly entidad: EntidadDelDiccionario;
  readonly campos: readonly CampoDelDiccionario[];
  readonly filtros: readonly FiltroValidado[];
  readonly orden: {
    readonly campo: CampoDelDiccionario;
    readonly sentido: "asc" | "desc";
  } | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIA = /^(\d{4})-(\d{2})-(\d{2})$/;

function dia(texto: string): Date | null {
  const partes = DIA.exec(texto);
  if (partes === null) {
    return null;
  }
  const fecha = new Date(`${texto}T00:00:00.000Z`);
  return Number.isNaN(fecha.getTime()) ||
    fecha.toISOString().slice(0, 10) !== texto
    ? null
    : fecha;
}

function unValor(
  campo: CampoDelDiccionario,
  valor: unknown,
): ValorDeFiltro | null {
  switch (campo.tipo) {
    case "texto":
      return typeof valor === "string" ? valor : null;
    case "numero":
      return typeof valor === "number" && Number.isInteger(valor)
        ? valor
        : null;
    case "booleano":
      return typeof valor === "boolean" ? valor : null;
    case "id":
      return typeof valor === "string" && UUID.test(valor) ? valor : null;
    case "fecha":
      return typeof valor === "string" ? dia(valor) : null;
    default:
      return null;
  }
}

const rechazo = (campo: string, mensaje: string) =>
  new RechazoPorCampos({ [campo]: mensaje });

/**
 * Valida el pedido contra el diccionario del rol. Lanza `RechazoPorCampos`
 * (código `ENTRADA`) si algo no está en la lista cerrada o el valor no es del
 * tipo del campo.
 */
export function validarConsulta(
  pedido: PedidoDeConsulta,
  rol: Rol,
  entidades: readonly EntidadDelDiccionario[] = ENTIDADES,
): ConsultaValidada {
  const entidad = entidadesPara(rol, entidades).find(
    (e) => e.nombre === pedido.entidad,
  );
  if (entidad === undefined) {
    throw rechazo("entidad", "No existe esa entidad. Pedí datos.describir.");
  }
  const delCampo = (nombre: string, donde: string) => {
    const c = entidad.campos.find((x) => x.nombre === nombre);
    if (c === undefined) {
      throw rechazo(
        donde,
        `El campo «${nombre}» no existe en ${entidad.nombre}. Pedí datos.describir.`,
      );
    }
    return c;
  };
  const campos =
    pedido.campos === undefined || pedido.campos.length === 0
      ? entidad.campos
      : [...new Set(pedido.campos)].map((n) => delCampo(n, "campos"));
  const filtros = (pedido.filtros ?? []).map((f): FiltroValidado => {
    const campo = delCampo(f.campo, "filtros");
    if (
      !campo.filtrable ||
      !OPERADORES_POR_TIPO[campo.tipo].includes(f.operador)
    ) {
      throw rechazo(
        "filtros",
        `El campo «${campo.nombre}» no admite el operador «${f.operador}».`,
      );
    }
    if (f.operador === "en") {
      if (!Array.isArray(f.valor)) {
        throw rechazo("filtros", "El operador «en» pide una lista de valores.");
      }
      const valores = (f.valor as readonly unknown[]).map((v) =>
        unValor(campo, v),
      );
      if (valores.some((v) => v === null)) {
        throw rechazo(
          "filtros",
          `Algún valor no es válido para «${campo.nombre}» (${campo.tipo}).`,
        );
      }
      return { campo, operador: f.operador, valor: valores as ValorDeFiltro[] };
    }
    const valor = unValor(campo, f.valor);
    if (valor === null) {
      throw rechazo(
        "filtros",
        `El valor no es válido para «${campo.nombre}» (${campo.tipo}).`,
      );
    }
    return { campo, operador: f.operador, valor };
  });
  let orden: ConsultaValidada["orden"] = null;
  if (pedido.orden !== undefined) {
    const campo = delCampo(pedido.orden.campo, "orden");
    if (!campo.ordenable) {
      throw rechazo("orden", `No se puede ordenar por «${campo.nombre}».`);
    }
    orden = { campo, sentido: pedido.orden.sentido };
  }
  return { entidad, campos, filtros, orden };
}

// ---------- CSV seguro ----------

const PELIGROSAS = ["=", "+", "-", "@", "\t", "\r"];

/**
 * Una celda de texto que Excel podría tomar por fórmula se antepone con `'`.
 * Los importes y números salen por otro camino y no pasan por acá.
 */
export function celdaDeTextoSegura(texto: string): string {
  return texto !== "" && PELIGROSAS.includes(texto[0] as string)
    ? `'${texto}`
    : texto;
}

function entrecomillar(texto: string): string {
  return /[;"\n\r]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
}

export type CeldaDeCsv =
  | { readonly texto: string }
  | { readonly numero: string }
  | null;

/** CSV en UTF-8 con BOM y `;` (Excel en castellano). */
export function armarCsv(
  encabezados: readonly string[],
  filas: readonly (readonly CeldaDeCsv[])[],
): Uint8Array {
  const lineas = [
    encabezados.map((h) => entrecomillar(celdaDeTextoSegura(h))).join(";"),
    ...filas.map((fila) =>
      fila
        .map((celda) =>
          celda === null
            ? ""
            : "numero" in celda
              ? celda.numero
              : entrecomillar(celdaDeTextoSegura(celda.texto)),
        )
        .join(";"),
    ),
  ];
  return new TextEncoder().encode(`\uFEFF${lineas.join("\r\n")}\r\n`);
}

/** `123456` centavos → `1234,56` (coma decimal, sin separador de miles). */
export function centavosEnDecimal(centavos: bigint): string {
  const negativo = centavos < 0n;
  const abs = negativo ? -centavos : centavos;
  const texto = `${abs / 100n},${String(abs % 100n).padStart(2, "0")}`;
  return negativo ? `-${texto}` : texto;
}
