/**
 * Lectura de la biblioteca de Documentos (`/documentos`): todo lo que se subió
 * al sistema, con su origen, el servicio y el cliente. La misma consulta y los
 * mismos filtros que la pantalla (que la arma dentro de la página).
 */

import { z } from "zod";
import { armado } from "../../infraestructura/arranque/armado.ts";
import { filtroDeDocumentosFiscales } from "../documentos-fiscales.ts";
import { periodoDePantalla } from "../periodo.ts";
import { PARAMETROS_DE_PERIODO } from "./ayudas.ts";
import { definirOperacion, type Operacion } from "./operacion.ts";

const ORIGENES = [
  "cotizacion",
  "orden",
  "factura",
  "cobro",
  "egreso",
  "alcance",
  "cierre",
  "acuse",
] as const;
type Origen = (typeof ORIGENES)[number];

const POR_PAGINA = 30;

const normal = (texto: string) =>
  texto
    .toLocaleLowerCase("es")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");

const MES = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Argentina/Buenos_Aires",
  year: "numeric",
  month: "2-digit",
});
const DIA = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Buenos_Aires",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

type Dueno = {
  servicio: {
    id: string;
    codigo: string;
    cliente: { id: string; razonSocial: string };
  } | null;
  proveedor?: { id: string; razonSocial: string } | null;
};

const CON_SERVICIO = {
  select: {
    servicio: {
      select: {
        id: true,
        codigo: true,
        cliente: { select: { id: true, razonSocial: true } },
      },
    },
  },
} as const;

export const listarDocumentos = definirOperacion({
  nombre: "documentos.listar",
  descripcion:
    "Lista los documentos subidos al sistema en un período (mes, o desde y hasta en aaaa-mm), con búsqueda por nombre y filtros por procedencia, cliente y servicio. Cada uno trae su procedencia (cotización, orden de compra, factura, cobro, egreso, alcance, cierre de mes o acuse fiscal), servicio, cliente y quién lo subió. Son 30 por página.",
  tipo: "lectura",
  usaIa: false,
  entrada: z
    .object({
      buscar: z.string().max(100).optional(),
      procedencia: z.enum(ORIGENES).optional(),
      cliente: z.string().max(64).optional(),
      servicio: z.string().max(64).optional(),
      pagina: z.union([z.number().int().min(1), z.string().max(10)]).optional(),
      ...PARAMETROS_DE_PERIODO,
    })
    .strict(),
  async ejecutar({ rol }, entrada) {
    const { prisma } = armado();
    const { periodo } = periodoDePantalla(entrada, "este-mes");
    const [documentos, usuarios] = await Promise.all([
      prisma.documento.findMany({
        where: { eliminadoEn: null, ...filtroDeDocumentosFiscales(rol) },
        select: {
          id: true,
          nombre: true,
          tipoMime: true,
          tamano: true,
          creadoEn: true,
          creadoPor: true,
          cotizaciones: CON_SERVICIO,
          ordenesCompra: CON_SERVICIO,
          facturas: CON_SERVICIO,
          cobros: { select: { factura: CON_SERVICIO } },
          egresos: {
            select: {
              ...CON_SERVICIO.select,
              proveedor: { select: { id: true, razonSocial: true } },
            },
          },
          deServicios: CON_SERVICIO,
          cierreDeMes: { select: { id: true } },
          acusesDeObligaciones: { take: 1, select: { id: true } },
        },
        orderBy: { creadoEn: "desc" },
      }),
      prisma.usuario.findMany({
        select: { id: true, nombre: true, email: true },
      }),
    ]);
    const nombres = new Map(
      usuarios.map((u) => [u.id, u.nombre ?? u.email.split("@")[0] ?? u.email]),
    );
    const filas = documentos.map((d) => {
      const candidatos: readonly (readonly [Origen, readonly Dueno[]])[] = [
        ["cotizacion", d.cotizaciones],
        ["orden", d.ordenesCompra],
        ["factura", d.facturas],
        ["cobro", d.cobros.map((c) => c.factura)],
        ["egreso", d.egresos],
        ["alcance", d.deServicios],
      ];
      const [origen, duenos] =
        candidatos.find(([, l]) => l.length > 0) ??
        ([
          d.cierreDeMes !== null
            ? "cierre"
            : d.acusesDeObligaciones.length > 0
              ? "acuse"
              : null,
          [],
        ] as const);
      const dueno = duenos[0];
      const servicio = dueno?.servicio ?? null;
      const cliente = servicio?.cliente ?? dueno?.proveedor ?? null;
      const persona =
        typeof d.creadoPor === "object" &&
        d.creadoPor !== null &&
        "usuarioId" in d.creadoPor
          ? nombres.get(String(d.creadoPor.usuarioId))
          : undefined;
      return {
        id: d.id,
        nombre: d.nombre,
        tipoMime: d.tipoMime,
        tamano: d.tamano,
        mes: MES.format(d.creadoEn),
        fecha: DIA.format(d.creadoEn),
        procedencia: origen,
        servicio:
          servicio === null
            ? null
            : { id: servicio.id, codigo: servicio.codigo },
        cliente,
        persona: persona ?? "",
      };
    });
    const buscado = normal((entrada.buscar ?? "").trim());
    const filtradas = filas.filter(
      (f) =>
        (entrada.procedencia === undefined ||
          f.procedencia === entrada.procedencia) &&
        (entrada.cliente === undefined || f.cliente?.id === entrada.cliente) &&
        (entrada.servicio === undefined ||
          f.servicio?.id === entrada.servicio) &&
        f.mes >= periodo.desde &&
        f.mes <= periodo.hasta &&
        (buscado === "" || normal(f.nombre).includes(buscado)),
    );
    const paginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA));
    const pagina = Math.min(
      Math.max(1, Number.parseInt(String(entrada.pagina ?? ""), 10) || 1),
      paginas,
    );
    return {
      periodo: { desde: periodo.desde, hasta: periodo.hasta },
      total: filtradas.length,
      pagina,
      paginas,
      documentos: filtradas
        .slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA)
        .map(({ mes: _mes, ...fila }) => fila),
    };
  },
});

export const OPERACIONES_DE_DOCUMENTOS: readonly Operacion[] = [
  listarDocumentos,
];
