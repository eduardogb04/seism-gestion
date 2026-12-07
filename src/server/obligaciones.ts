import { z } from "zod";
import { nombreDeMoneda } from "../casos-uso/abm/definicion.ts";
import { nombreDeJurisdiccion } from "../dominio/compartido/fiscal.ts";
import {
  crearImporte,
  formatearImporte,
  formatearMonto,
} from "../dominio/compartido/importe.ts";
import { importeSugerido } from "../dominio/impuestos/obligaciones.ts";
import { armado } from "../infraestructura/arranque/armado.ts";
import { leerImpuestosDelMes } from "./impuestos.ts";

export const ANIO_FISCAL = z.coerce.number().int().min(1900).max(9998);
export const ID_FISCAL = z.uuid();

export function hoyFiscal(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export const fechaFiscal = (dia: string) => new Date(`${dia}T00:00:00Z`);
export const aDiaFiscal = (fecha: Date) => fecha.toISOString().slice(0, 10);

export function listarVencimientos(anio: number) {
  return armado().prisma.obligacionVencimiento.findMany({
    where: { periodo: { startsWith: `${anio}-` } },
    include: {
      obligacion: true,
      presentadoPor: { select: { nombre: true, email: true } },
    },
    orderBy: [
      { fecha: "asc" },
      { obligacion: { nombre: "asc" } },
      { id: "asc" },
    ],
  });
}

export function leerVencimiento(id: string) {
  return armado().prisma.obligacionVencimiento.findUnique({
    where: { id },
    include: {
      obligacion: true,
      presentadoPor: { select: { nombre: true, email: true } },
    },
  });
}

export function importeFiscal(centavos: bigint | null, moneda: string | null) {
  return centavos !== null && (moneda === "ARS" || moneda === "USD")
    ? crearImporte(centavos, moneda)
    : null;
}

export function mostrarImporteFiscal(
  centavos: bigint | null,
  moneda: string | null,
): string {
  const importe = importeFiscal(centavos, moneda);
  return importe === null ? "—" : formatearImporte(importe);
}

type Vencimiento = NonNullable<Awaited<ReturnType<typeof leerVencimiento>>>;

export async function sugerenciaDelVencimiento(v: Vencimiento) {
  const tipo = v.obligacion.tipo;
  if (tipo !== "iibb" && tipo !== "iva") return null;
  const mes = await leerImpuestosDelMes(v.periodo);
  return importeSugerido(
    tipo,
    mes.posicion.resultado,
    mes.iibb.filas.map((f) => f.saldo),
  );
}

export async function precargaDeEgreso(id: string) {
  const valido = ID_FISCAL.safeParse(id);
  if (!valido.success) return null;
  const v = await leerVencimiento(valido.data);
  if (v === null || v.pagadoEn !== null) return null;
  const { prisma } = armado();
  const pagoIibb = v.obligacion.tipo === "iibb";
  const impuestos =
    pagoIibb || (v.importeCentavos === null && v.obligacion.tipo === "iva")
      ? await leerImpuestosDelMes(v.periodo)
      : null;
  const jurisdicciones =
    impuestos?.iibb.filas.flatMap((f) =>
      f.jurisdiccion === null ? [] : [f.jurisdiccion],
    ) ?? [];
  const jurisdiccion =
    pagoIibb && jurisdicciones.length === 1 && jurisdicciones[0] !== undefined
      ? nombreDeJurisdiccion(jurisdicciones[0])
      : undefined;
  const [centro, proveedores] = await Promise.all([
    prisma.centroCosto.findFirst({
      where: {
        nombre: { equals: "Administración", mode: "insensitive" },
        activo: true,
        eliminadoEn: null,
      },
      orderBy: { id: "asc" },
    }),
    prisma.proveedor.findMany({
      where: {
        activo: true,
        eliminadoEn: null,
        OR: [jurisdiccion, "ARCA"].flatMap((nombre) =>
          nombre === undefined
            ? []
            : [
                {
                  razonSocial: {
                    contains: nombre.replaceAll("_", " "),
                    mode: "insensitive" as const,
                  },
                },
              ],
        ),
      },
      orderBy: { razonSocial: "asc" },
    }),
  ]);
  const proveedor =
    (jurisdiccion === undefined
      ? undefined
      : proveedores.find((p) =>
          p.razonSocial
            .toLocaleLowerCase("es-AR")
            .includes(jurisdiccion.toLocaleLowerCase("es-AR")),
        )) ?? proveedores.find((p) => /\barca\b/i.test(p.razonSocial));
  const sugerido =
    impuestos === null
      ? null
      : importeSugerido(
          v.obligacion.tipo,
          impuestos.posicion.resultado,
          impuestos.iibb.filas.map((f) => f.saldo),
        );
  const importe = importeFiscal(v.importeCentavos, v.importeMoneda) ?? sugerido;
  return {
    vencimiento: v,
    escrito: {
      concepto: `${v.obligacion.nombre} · ${v.periodo}`,
      fecha: hoyFiscal(),
      vencimiento: aDiaFiscal(v.fecha),
      ...(centro === null ? {} : { centroCostoId: centro.id }),
      ...(proveedor === undefined ? {} : { proveedorId: proveedor.id }),
      ...(importe === null || importe.centavos <= 0n
        ? {}
        : {
            importe: formatearMonto(
              crearImporte(importe.centavos, importe.moneda),
            ),
            [nombreDeMoneda("importe")]: importe.moneda,
          }),
    },
  };
}
