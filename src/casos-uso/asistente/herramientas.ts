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
  tildar_hito: z
    .object({
      servicio: codigo,
      hito_id: uuid,
      cumplido: z.boolean(),
    })
    .strict(),
  crear_recordatorio: z
    .object({
      titulo: z.string().trim().min(2).max(120),
      fecha: dia,
      hora: z
        .string()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "La hora va como hh:mm.")
        .nullish()
        .transform((valor) => valor ?? null),
      para_todos: z
        .boolean()
        .nullish()
        .transform((valor) => valor ?? false),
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
] as const satisfies readonly NombreDeHerramienta[];

export const ACCIONES_DE_HACER = [
  "tildar_hito",
  "crear_recordatorio",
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
    nombre: "tildar_hito",
    descripcion:
      "PROPONE tildar o destildar un hito de un servicio (no lo hace: la persona confirma). El hito_id sale de la herramienta servicio.",
    parametros: objeto(
      {
        servicio: CODIGO_JSON,
        hito_id: { type: "string", description: "Id del hito." },
        cumplido: {
          type: "boolean",
          description: "true para tildar, false para destildar.",
        },
      },
      ["servicio", "hito_id", "cumplido"],
    ),
  },
  {
    nombre: "crear_recordatorio",
    descripcion:
      "PROPONE crear un recordatorio en el calendario (la persona confirma). Resolvé vos las fechas relativas («el viernes») a aaaa-mm-dd con la fecha de hoy.",
    parametros: objeto(
      {
        titulo: { type: "string" },
        fecha: FECHA,
        hora: {
          type: "string",
          description: "hh:mm; omitila si no tiene hora.",
        },
        para_todos: {
          type: "boolean",
          description:
            "true si lo ve todo el equipo; false si es solo de la persona.",
        },
      },
      ["titulo", "fecha"],
    ),
  },
  {
    nombre: "registrar_egreso_desde_adjunto",
    descripcion:
      "PROPONE registrar un egreso leyendo el comprobante que la persona adjuntó al chat (la persona confirma). Pasá el adjunto_id que figura en su mensaje y, o bien el servicio, o bien gastos_generales=true. Si el proveedor del comprobante no está cargado, la misma propuesta lo da de alta (marcado para revisar): no hace falta otra herramienta.",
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
      },
      ["adjunto_id"],
    ),
  },
];
