/**
 * La lista cerrada de herramientas del asistente (A2). El modelo solo puede
 * pedir estas, y cada pedido se valida acá con Zod (sin claves de más) antes
 * de que nada se ejecute: el servidor no le cree al modelo.
 *
 * - **consultar**: se ejecutan solas y devuelven datos.
 * - **hacer**: nunca escriben; devuelven una *propuesta* que la persona
 *   confirma con botones.
 */
import { z } from "zod";
import { esDiaValido } from "../../dominio/compartido/reloj.ts";
import type {
  AccionDeHacer,
  DefinicionDeHerramienta,
} from "../../puertos/asistente.ts";
import type { ValorJson } from "../../puertos/ia.ts";

const CODIGO = /^SRV-\d{4}-\d{3,6}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const dia = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha va como aaaa-mm-dd.")
  .refine(esDiaValido, "Esa fecha no existe.");
const codigo = z
  .string()
  .trim()
  .regex(CODIGO, "El código es como SRV-2026-007.")
  .transform((valor) => valor.toUpperCase());
const uuid = z.string().regex(UUID, "El identificador no es válido.");

export const ESQUEMAS = {
  buscar: z.object({ texto: z.string().trim().min(2).max(80) }).strict(),
  servicio: z.object({ codigo }).strict(),
  por_cobrar: z.object({}).strict(),
  por_pagar: z.object({}).strict(),
  agenda: z.object({ desde: dia, hasta: dia }).strict(),
  facturado: z
    .object({ mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) })
    .strict(),
  buscar_operaciones: z
    .object({ texto: z.string().trim().min(2).max(120) })
    .strict(),
  usar_operacion: z
    .object({
      nombre: z.string().trim().min(3).max(80),
      entrada: z.record(z.string(), z.unknown()).default({}),
    })
    .strict(),
  registrar_egreso_desde_adjunto: z
    .object({
      adjunto_id: uuid,
      servicio: codigo.nullish().transform((valor) => valor ?? null),
      gastos_generales: z
        .boolean()
        .nullish()
        .transform((valor) => valor ?? false),
      // Lo escribe la persona cuando en el comprobante no se pudo leer.
      cuit_proveedor: z
        .string()
        .trim()
        .max(20)
        .nullish()
        .transform((valor) => valor || null),
      sin_proveedor: z
        .boolean()
        .nullish()
        .transform((valor) => valor ?? false),
    })
    .strict()
    .refine(
      ({ servicio, gastos_generales }) =>
        (servicio !== null) !== gastos_generales,
      "Tiene que ser de un servicio o de gastos generales, no las dos ni ninguna.",
    ),
} as const;

export type NombreDeHerramienta = keyof typeof ESQUEMAS;

export const CONSULTAS = [
  "buscar",
  "servicio",
  "por_cobrar",
  "por_pagar",
  "agenda",
  "facturado",
  "buscar_operaciones",
] as const satisfies readonly NombreDeHerramienta[];

export const ACCIONES_DE_HACER = [
  "usar_operacion",
  "registrar_egreso_desde_adjunto",
] as const satisfies readonly (NombreDeHerramienta & AccionDeHacer)[];

export function esNombreDeHerramienta(
  nombre: string,
): nombre is NombreDeHerramienta {
  return Object.hasOwn(ESQUEMAS, nombre);
}

export function esAccionDeHacer(
  nombre: NombreDeHerramienta,
): nombre is (typeof ACCIONES_DE_HACER)[number] {
  return (ACCIONES_DE_HACER as readonly string[]).includes(nombre);
}

const objeto = (
  propiedades: { readonly [clave: string]: ValorJson },
  requeridas: readonly string[],
): ValorJson => ({
  type: "object",
  properties: propiedades,
  required: requeridas,
  additionalProperties: false,
});

const FECHA = { type: "string", description: "Fecha aaaa-mm-dd." };
const CODIGO_JSON = {
  type: "string",
  description: "Código del servicio, como SRV-2026-007.",
};

/** Lo que se le ofrece al modelo: nombre, para qué sirve y el esquema JSON de los argumentos. */
export const DEFINICIONES: readonly DefinicionDeHerramienta[] = [
  {
    nombre: "buscar",
    descripcion:
      "Busca servicios, clientes y proveedores por texto (código, título, razón social, CUIT).",
    parametros: objeto({ texto: { type: "string" } }, ["texto"]),
  },
  {
    nombre: "servicio",
    descripcion:
      "Estado de un servicio: cliente, etapa, hitos (con su id y si están cumplidos), órdenes de compra con saldo, facturado y cobrado.",
    parametros: objeto({ codigo: CODIGO_JSON }, ["codigo"]),
  },
  {
    nombre: "por_cobrar",
    descripcion:
      "Facturas con saldo por cobrar: totales por moneda, cuánto está vencido y las 10 primeras.",
    parametros: objeto({}, []),
  },
  {
    nombre: "por_pagar",
    descripcion:
      "Egresos con saldo por pagar: totales por moneda, cuánto está vencido y los 10 primeros.",
    parametros: objeto({}, []),
  },
  {
    nombre: "agenda",
    descripcion:
      "Lo que hay en el calendario entre dos fechas (vencimientos, cobros, pagos, recordatorios). Máximo 31 días.",
    parametros: objeto({ desde: FECHA, hasta: FECHA }, ["desde", "hasta"]),
  },
  {
    nombre: "facturado",
    descripcion: "Total facturado de un mes, por moneda.",
    parametros: objeto(
      { mes: { type: "string", description: "Mes aaaa-mm." } },
      ["mes"],
    ),
  },
  {
    nombre: "buscar_operaciones",
    descripcion:
      "Busca, entre todo lo que el sistema sabe hacer, las operaciones que sirven para lo que pidió la persona (por ejemplo «proveedores», «recordatorio», «hito», «factura»). Devuelve hasta 8 con su nombre, para qué sirve, si lee o cambia datos y el esquema de lo que piden. Después se usan con usar_operacion.",
    parametros: objeto(
      {
        texto: {
          type: "string",
          description: "Palabras clave de lo que se quiere hacer o consultar.",
        },
      },
      ["texto"],
    ),
  },
  {
    nombre: "usar_operacion",
    descripcion:
      "Usa una operación que devolvió buscar_operaciones, con su entrada tal como la pide el esquema. Una lectura se ejecuta y devuelve los datos. Una que cambia algo NO lo cambia: arma una propuesta que la persona confirma con botones (vos no podés confirmar). Nunca inventes ids: buscalos antes con una lectura.",
    parametros: objeto(
      {
        nombre: {
          type: "string",
          description:
            "Nombre exacto de la operación, como modulo.verbo_objeto.",
        },
        entrada: {
          type: "object",
          description: "Los campos que pide el esquema de la operación.",
        },
      },
      ["nombre"],
    ),
  },
  {
    nombre: "registrar_egreso_desde_adjunto",
    descripcion:
      "PROPONE registrar un egreso leyendo el comprobante que la persona adjuntó al chat (la persona confirma). Pasá el adjunto_id que figura en su mensaje y, o bien el servicio, o bien gastos_generales=true. Si el proveedor del comprobante no está cargado, la misma propuesta lo da de alta (marcado para revisar): no hace falta otra herramienta. Si responde que no pudo leer el CUIT, pedíselo a la persona y volvé a llamar con cuit_proveedor tal como lo escriba (nunca lo inventes ni lo completes vos), o con sin_proveedor=true si no lo tiene.",
    parametros: objeto(
      {
        adjunto_id: { type: "string" },
        servicio: {
          type: "string",
          description: "Código del servicio; omitilo si es gasto general.",
        },
        gastos_generales: {
          type: "boolean",
          description: "true si es un gasto general, sin servicio.",
        },
        cuit_proveedor: {
          type: "string",
          description:
            "Solo el CUIT del proveedor que escribió la persona en el chat.",
        },
        sin_proveedor: {
          type: "boolean",
          description:
            "true si la persona pide registrarlo sin proveedor porque no tiene el CUIT.",
        },
      },
      ["adjunto_id"],
    ),
  },
];
