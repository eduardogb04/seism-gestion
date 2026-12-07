import type { Prisma } from "../../adaptadores/prisma/generado/client.ts";
import { fechaHoraLocalDe } from "../../adaptadores/reloj/sistema.ts";
import {
  crearImporte,
  type Importe,
  type Moneda,
} from "../../dominio/compartido/importe.ts";
import {
  type FechaHora,
  formatearISO,
  parsearISO,
  sumarDias,
} from "../../dominio/compartido/reloj.ts";
import type { DatosDeProyeccion } from "../../dominio/proyeccion/calculo.ts";
import { type Cuota, proximaCuota } from "../../dominio/servicios/devengado.ts";
import {
  type CobroDeHito,
  centesimasDePorcentaje,
} from "../../dominio/servicios/hitos-cobrables.ts";
import { aDia, aFecha } from "../bancos/comun.ts";

const vigente = { eliminadoEn: null };
const dia = (fecha: FechaHora) => formatearISO(fecha).slice(0, 10);
const leerDia = (fecha: Date) => parsearISO(`${aDia(fecha)}T00:00:00.000`);

function importeDe(centavos: bigint, moneda: string): Importe<Moneda> | null {
  return moneda === "ARS" || moneda === "USD"
    ? crearImporte(centavos, moneda)
    : null;
}

function cobroDe(hito: {
  readonly importeCentavos: bigint | null;
  readonly importeMoneda: string | null;
  readonly porcentaje: { toString(): string } | null;
}): CobroDeHito | null {
  if (hito.importeCentavos !== null && hito.importeMoneda !== null) {
    const importe = importeDe(hito.importeCentavos, hito.importeMoneda);
    return importe === null ? null : { tipo: "importe", ...importe };
  }
  const centesimas = centesimasDePorcentaje(hito.porcentaje?.toString() ?? "");
  return centesimas === null ? null : { tipo: "porcentaje", centesimas };
}

export async function leerEntradasDeServicios(
  tx: Prisma.TransactionClient,
  hoy: FechaHora,
  hasta: string,
) {
  const servicios = await tx.servicio.findMany({
    where: {
      ...vigente,
      ordenesCompra: { some: { ...vigente, reemplazadaEn: null } },
      OR: [
        { facturacion: "mensual" },
        { hitos: { some: { ...vigente, cobrable: true } } },
      ],
    },
    select: {
      id: true,
      codigo: true,
      facturacion: true,
      fechaInicioReal: true,
      vigenciaHasta: true,
      cliente: { select: { razonSocial: true } },
      eventos: {
        orderBy: { posicion: "desc" },
        take: 1,
        select: { a: true, en: true },
      },
      ordenesCompra: {
        where: { ...vigente, reemplazadaEn: null },
        orderBy: [{ fecha: "desc" }, { creadoEn: "desc" }, { id: "desc" }],
        take: 1,
        include: {
          ampliaciones: { where: vigente, select: { importeCentavos: true } },
        },
      },
      cuotas: { where: vigente, orderBy: { posicion: "asc" } },
      facturas: {
        where: {
          ...vigente,
          tipo: "factura",
          adicional: false,
          periodo: { not: null, lte: aFecha(hasta) },
        },
        select: { periodo: true },
      },
      hitos: {
        where: { ...vigente, cobrable: true },
        orderBy: { orden: "asc" },
      },
    },
    orderBy: { codigo: "asc" },
  });
  const cuotas: DatosDeProyeccion["cuotas"][number][] = [];
  const hitos: DatosDeProyeccion["hitos"][number][] = [];
  for (const servicio of servicios) {
    const [evento] = servicio.eventos;
    const [oc] = servicio.ordenesCompra;
    if (evento?.a !== "en_ejecucion" || oc === undefined) continue;
    const orden = importeDe(
      oc.ampliaciones.reduce(
        (suma, a) => suma + a.importeCentavos,
        oc.importeCentavos,
      ),
      oc.importeMoneda,
    );
    if (orden === null) continue;
    const referencia = {
      contraparte: servicio.cliente.razonSocial,
      enlace: `/servicios/${servicio.id}`,
    };

    for (const hito of servicio.hitos) {
      hitos.push({
        ...referencia,
        id: hito.id,
        concepto: `${servicio.codigo} · ${hito.texto}`,
        fechaEstimada: null,
        cobro: cobroDe(hito),
        orden,
      });
    }
    if (servicio.facturacion !== "mensual") continue;
    const inicio =
      servicio.fechaInicioReal === null
        ? null
        : leerDia(servicio.fechaInicioReal);
    const inicioReal = inicio?.ok
      ? inicio.fechaHora
      : fechaHoraLocalDe(evento.en);
    const vigenciaHasta =
      servicio.vigenciaHasta === null ? hasta : aDia(servicio.vigenciaHasta);
    const ajustes: Cuota[] = servicio.cuotas.flatMap((c) => {
      const desde = leerDia(c.desdeMes);
      const importe = importeDe(c.importeCentavos, c.importeMoneda);
      return desde.ok && importe !== null
        ? [{ desde: desde.fechaHora, importe }]
        : [];
    });
    const facturados = new Set(
      servicio.facturas.flatMap(({ periodo }) =>
        periodo === null ? [] : [aDia(periodo).slice(0, 7)],
      ),
    );

    let buscarDesde = hoy;
    for (;;) {
      const cuota = proximaCuota({
        modalidad: "mensual",
        estado: evento.a,
        orden,
        cuotas: ajustes,
        inicioReal,
        fecha: buscarDesde,
      });
      if (cuota === null) break;
      const fecha = dia(cuota.dia);
      const periodo = fecha.slice(0, 7);
      if (fecha > hasta || fecha > vigenciaHasta) break;
      buscarDesde = sumarDias(cuota.dia, 1);
      if (facturados.has(periodo)) continue;
      cuotas.push({
        ...referencia,
        id: `${servicio.id}:${periodo}`,
        concepto: `${servicio.codigo} · cuota ${periodo}`,
        fecha,
        importe: cuota.importe,
        diasDePago: null,
      });
    }
  }
  return { cuotas, hitos };
}
