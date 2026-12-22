/**
 * Lo que muestran el listado y la ficha de un cliente: sus servicios vivos, lo
 * que debe, lo facturado en el año y, si también es proveedor, lo que se le
 * pagó. Las pantallas reciben los números hechos.
 */

import {
  crearImporte,
  formatearImporte,
  type Importe,
  type Moneda,
} from "../dominio/compartido/importe.ts";
import { sumaPorMoneda } from "../dominio/servicios/avance.ts";
import {
  importeConSigno,
  type TipoDeComprobante,
} from "../dominio/servicios/comprobante.ts";
import { esViva } from "../dominio/servicios/estados.ts";
import { armado } from "../infraestructura/arranque/armado.ts";
import { esEstado, listadoDeServicios } from "./servicios.ts";

const CLIENTES_POR_PAGINA = 25;

const normal = (texto: string) =>
  texto
    .toLocaleLowerCase("es")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");

/** Cuántos servicios de cada cliente siguen su camino. */
async function vivosPorCliente(): Promise<ReadonlyMap<string, number>> {
  const servicios = await armado().prisma.servicio.findMany({
    where: { eliminadoEn: null },
    select: {
      clienteId: true,
      eventos: { orderBy: { posicion: "desc" }, take: 1, select: { a: true } },
    },
  });
  const vivos = new Map<string, number>();
  for (const { clienteId, eventos } of servicios) {
    const etapa = eventos[0]?.a;
    if (!esEstado(etapa) || esViva(etapa)) {
      vivos.set(clienteId, (vivos.get(clienteId) ?? 0) + 1);
    }
  }
  return vivos;
}

export type ClienteDelListado = {
  readonly id: string;
  readonly razonSocial: string;
  readonly cuit: string;
  readonly grupo: string;
  readonly esProveedor: boolean;
  readonly vivos: number;
  /** Lo que debe, una línea por moneda: `ARS 1.234,56`. */
  readonly saldos: readonly string[];
  readonly conVencido: boolean;
};

/** Los clientes que pasan la búsqueda (sin distinguir tildes) y el grupo (`sin`: los que no tienen), de a una página. */
export async function listadoDeClientes({
  buscar,
  grupo,
  pagina: pedida,
}: {
  readonly buscar: string;
  readonly grupo: string;
  readonly pagina: number;
}): Promise<{
  readonly clientes: readonly ClienteDelListado[];
  readonly total: number;
  readonly pagina: number;
  readonly paginas: number;
  readonly grupos: readonly (readonly [id: string, nombre: string])[];
  readonly haySinGrupo: boolean;
}> {
  const { prisma, cobros } = armado();
  const [todos, vivos, deudas] = await Promise.all([
    prisma.cliente.findMany({
      where: { eliminadoEn: null },
      select: {
        id: true,
        razonSocial: true,
        nombreCorto: true,
        cuit: true,
        proveedores: { where: { eliminadoEn: null }, select: { id: true } },
        grupo: { select: { id: true, nombre: true } },
      },
      orderBy: { razonSocial: "asc" },
    }),
    vivosPorCliente(),
    cobros.deudaPorCliente(),
  ]);
  const grupos = new Map(
    todos.flatMap(({ grupo: g }) => (g === null ? [] : [[g.id, g.nombre]])),
  );
  const buscado = normal(buscar);
  const digitos = buscar.replace(/\D/g, "");
  const elegidos = todos.filter(
    (c) =>
      (grupo === "" ||
        (grupo === "sin" ? c.grupo === null : c.grupo?.id === grupo)) &&
      (buscado === "" ||
        normal(c.razonSocial).includes(buscado) ||
        normal(c.nombreCorto ?? "").includes(buscado) ||
        (digitos !== "" && c.cuit.includes(digitos))),
  );
  const paginas = Math.max(1, Math.ceil(elegidos.length / CLIENTES_POR_PAGINA));
  const pagina = Math.min(Math.max(1, pedida), paginas);
  return {
    clientes: elegidos
      .slice((pagina - 1) * CLIENTES_POR_PAGINA, pagina * CLIENTES_POR_PAGINA)
      .map((c) => {
        const deuda = deudas.get(c.id);
        return {
          id: c.id,
          razonSocial: c.razonSocial,
          cuit: c.cuit,
          grupo: c.grupo?.nombre ?? "",
          esProveedor: c.proveedores.length > 0,
          vivos: vivos.get(c.id) ?? 0,
          saldos: deuda?.saldos ?? [],
          conVencido: (deuda?.vencidos.length ?? 0) > 0,
        };
      }),
    total: elegidos.length,
    pagina,
    paginas,
    grupos: [...grupos].sort(([, a], [, b]) => a.localeCompare(b, "es")),
    haySinGrupo: todos.some(({ grupo: g }) => g === null),
  };
}

type SumaDeColumna = {
  readonly importeMoneda: string;
  readonly _sum: { readonly importeCentavos: bigint | null };
};

const importeDe = ({ importeMoneda, _sum }: SumaDeColumna): Importe<Moneda> =>
  crearImporte(_sum.importeCentavos ?? 0n, importeMoneda as Moneda);

/** Una línea por moneda, sin las que quedaron en cero. */
const enTexto = (importes: readonly Importe<Moneda>[]): readonly string[] =>
  sumaPorMoneda(importes)
    .filter(({ centavos }) => centavos !== 0n)
    .map(formatearImporte);

/** Con cuántos días de anticipación avisa el calendario (para el punto ámbar de un vencimiento). */
async function diasDeAviso(): Promise<number> {
  const fila = await armado().prisma.configuracion.findUnique({
    where: { clave: "calendario.dias_de_aviso" },
    select: { valor: true },
  });
  const dias = Number.parseInt(fila?.valor ?? "", 10);
  return Number.isInteger(dias) && dias > 0 ? dias : 30;
}

/** Todo lo de la ficha de un cliente que no es suceso; `anio` es el de lo facturado y lo pagado. */
export async function fichaDeCliente(id: string, anio: number) {
  const { prisma, cobros } = armado();
  const fecha = {
    gte: new Date(`${anio}-01-01T00:00:00Z`),
    lt: new Date(`${anio + 1}-01-01T00:00:00Z`),
  };
  const [
    cliente,
    { servicios },
    deuda,
    sitios,
    camiones,
    proveedor,
    facturas,
    ultimo,
    egresos,
    avisarDesde,
  ] = await Promise.all([
    prisma.cliente.findFirstOrThrow({
      where: { id, eliminadoEn: null },
      select: {
        cuit: true,
        contactoNombre: true,
        contactoTelefono: true,
        contactoEmail: true,
        grupo: { select: { nombre: true } },
      },
    }),
    listadoDeServicios({
      buscar: "",
      clienteId: id,
      responsableId: "",
      tipoId: "",
    }),
    cobros.deudaDeCliente(id),
    prisma.sitio.findMany({
      where: { clienteId: id, eliminadoEn: null },
      orderBy: { nombre: "asc" },
    }),
    prisma.camion.findMany({
      where: { clienteId: id, eliminadoEn: null },
      orderBy: { patenteTractor: "asc" },
      include: {
        vencimientos: {
          where: { eliminadoEn: null, estado: "pendiente" },
          orderBy: { fecha: "asc" },
        },
      },
    }),
    prisma.proveedor.findFirst({
      where: { clienteId: id, eliminadoEn: null },
      select: { id: true },
    }),
    prisma.factura.groupBy({
      by: ["importeMoneda", "tipo"],
      where: {
        eliminadoEn: null,
        motivoAnulacion: null,
        fecha,
        servicio: { clienteId: id, eliminadoEn: null },
      },
      _sum: { importeCentavos: true },
    }),
    prisma.servicio.aggregate({
      where: { clienteId: id, eliminadoEn: null },
      _max: { fechaPedido: true },
    }),
    prisma.egreso.groupBy({
      by: ["importeMoneda"],
      where: {
        eliminadoEn: null,
        fecha,
        proveedor: { clienteId: id, eliminadoEn: null },
      },
      _sum: { importeCentavos: true },
    }),
    diasDeAviso(),
  ]);
  return {
    cliente,
    /** Los vivos primero y, dentro de cada grupo, el código más nuevo. */
    servicios: [...servicios].sort(
      (a, b) =>
        Number(esViva(b.etapa)) - Number(esViva(a.etapa)) ||
        b.codigo.localeCompare(a.codigo),
    ),
    vivos: servicios.filter(({ etapa }) => esViva(etapa)).length,
    deuda,
    sitios,
    camiones,
    diasDeAviso: avisarDesde,
    proveedorId: proveedor?.id ?? null,
    /** Facturas + notas de débito − notas de crédito (Eduardo, 27/11), sin IVA. */
    facturado: enTexto(
      facturas.map((grupo) =>
        importeConSigno(grupo.tipo as TipoDeComprobante, importeDe(grupo)),
      ),
    ),
    pagadoComoProveedor: enTexto(egresos.map(importeDe)),
    ultimoPedido: ultimo._max.fechaPedido?.toISOString().slice(0, 10) ?? null,
  };
}
