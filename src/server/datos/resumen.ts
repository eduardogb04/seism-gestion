/**
 * `datos.resumir` (O7): las cuentas de plata las hace el sistema, con las
 * mismas piezas que ya usan las pantallas:
 *  - saldos por cobrar, facturado y cobrado: `conSusCobros` (cobranza.ts), la
 *    misma regla de `/servicios/por-cobrar` y del avance del servicio;
 *  - saldos por pagar: `repos.pagos.porPagar`, lo de `/egresos/pagos`;
 *  - sumas: `sumaEn` del dominio, en centavos.
 * Las monedas no se mezclan. La IA no vuelve a sumar nada.
 */

import { crearTransaccionalPrisma } from "../../adaptadores/prisma/transaccion.ts";
import { TODAS } from "../../casos-uso/compartido/movimientos.ts";
import { conSusCobros } from "../../casos-uso/servicios/cobranza.ts";
import {
  crearImporte,
  type Importe,
  type Moneda,
} from "../../dominio/compartido/importe.ts";
import {
  restarEnMoneda,
  sumarEnMoneda,
} from "../../dominio/compartido/saldo.ts";
import { facturadoNeto } from "../../dominio/servicios/cobro.ts";
import { importeConSigno } from "../../dominio/servicios/comprobante.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import type { Rol } from "../../puertos/repositorios/usuarios.ts";
import { etapasDeServicios } from "./entidades.ts";
import {
  type FilaDeResumen,
  type Hecho,
  type InfoDeServicio,
  type PedidoDeResumen,
  resumirHechos,
  validarResumen,
} from "./resumen-nucleo.ts";

type Fila = Record<string, unknown>;

const dia = (fecha: unknown): string =>
  fecha instanceof Date ? fecha.toISOString().slice(0, 10) : String(fecha);

const importeDe = (centavos: unknown, moneda: unknown): Importe<Moneda> =>
  crearImporte(BigInt(centavos as bigint), moneda as Moneda);

type Delegado = { findMany(args: unknown): Promise<Fila[]> };

async function serviciosPorId(): Promise<
  Map<string, InfoDeServicio & { fechaPedido: string; eliminado: boolean }>
> {
  const filas = await (
    armado().prisma.servicio as unknown as Delegado
  ).findMany({
    select: {
      id: true,
      clienteId: true,
      tipoServicioId: true,
      responsableId: true,
      fechaPedido: true,
      eliminadoEn: true,
      cliente: {
        select: { razonSocial: true, grupo: { select: { nombre: true } } },
      },
      tipoServicio: { select: { nombre: true } },
      responsable: { select: { nombre: true, email: true } },
    },
  });
  const etapas = await etapasDeServicios();
  return new Map(
    filas.map((f) => {
      const cliente = f.cliente as {
        razonSocial: string;
        grupo: { nombre: string } | null;
      };
      const responsable = f.responsable as {
        nombre: string | null;
        email: string;
      };
      return [
        String(f.id),
        {
          clienteId: String(f.clienteId),
          cliente: cliente.razonSocial,
          grupo: cliente.grupo?.nombre ?? null,
          tipoId: String(f.tipoServicioId),
          tipo: (f.tipoServicio as { nombre: string }).nombre,
          responsableId: String(f.responsableId),
          responsable: responsable.nombre ?? responsable.email,
          etapa: etapas.get(String(f.id)) ?? "creado",
          fechaPedido: dia(f.fechaPedido),
          eliminado: f.eliminadoEn !== null,
        },
      ];
    }),
  );
}

/** Los comprobantes con saldo y sus cobros, como en Por cobrar y en el avance. */
async function ventas() {
  const transaccional = crearTransaccionalPrisma(armado().prisma);
  return transaccional.ejecutar(async (repos) => {
    const vigentes = await repos.facturas.vigentesConServicio();
    const facturas = vigentes.map(({ factura }) => factura);
    const cobros = await repos.cobros.listarDe(
      facturas.map(({ valor }) => valor.id),
    );
    return { facturas, comprobantes: conSusCobros(facturas, cobros) };
  });
}

async function egresosVigentes() {
  return (armado().prisma.egreso as unknown as Delegado).findMany({
    where: { eliminadoEn: null },
    select: {
      id: true,
      fecha: true,
      servicioId: true,
      importeCentavos: true,
      importeMoneda: true,
      centroCosto: { select: { clase: true } },
    },
  });
}

async function hechosDe(medida: string): Promise<Hecho[]> {
  switch (medida) {
    case "facturado": {
      const { comprobantes } = await ventas();
      return comprobantes.map(({ factura, saldo }) => ({
        fecha: factura.valor.fecha,
        servicioId: factura.valor.servicioId,
        importe: facturadoNeto(saldo),
      }));
    }
    case "por_cobrar": {
      const { comprobantes } = await ventas();
      return comprobantes.map(({ factura, saldo }) => ({
        fecha: factura.valor.fecha,
        servicioId: factura.valor.servicioId,
        importe: saldo.saldo,
      }));
    }
    case "cobrado": {
      const { comprobantes } = await ventas();
      return comprobantes.flatMap(({ factura, cobros }) =>
        cobros.map(({ valor }) => ({
          fecha: valor.fecha,
          servicioId: factura.valor.servicioId,
          importe:
            valor.retencion === null
              ? valor.importe
              : sumarEnMoneda(valor.importe, valor.retencion),
        })),
      );
    }
    case "egresos": {
      const egresos = await egresosVigentes();
      return egresos.map((e) => ({
        fecha: dia(e.fecha),
        servicioId: e.servicioId === null ? null : String(e.servicioId),
        importe: importeDe(e.importeCentavos, e.importeMoneda),
      }));
    }
    case "pagado": {
      const pagos = await (
        armado().prisma.pago as unknown as Delegado
      ).findMany({
        where: { eliminadoEn: null, egreso: { eliminadoEn: null } },
        select: {
          fecha: true,
          importeCentavos: true,
          importeMoneda: true,
          egreso: { select: { servicioId: true } },
        },
      });
      return pagos.map((p) => {
        const servicioId = (p.egreso as { servicioId: string | null })
          .servicioId;
        return {
          fecha: dia(p.fecha),
          servicioId,
          importe: importeDe(p.importeCentavos, p.importeMoneda),
        };
      });
    }
    case "por_pagar": {
      const egresos = await egresosVigentes();
      const servicioDe = new Map(
        egresos.map((e) => [
          String(e.id),
          e.servicioId === null ? null : String(e.servicioId),
        ]),
      );
      const { filas } = await crearTransaccionalPrisma(
        armado().prisma,
      ).ejecutar((repos) =>
        repos.pagos.porPagar({
          incluirPagados: false,
          saltear: 0,
          cantidad: TODAS,
        }),
      );
      return filas.map((f) => ({
        fecha: f.fecha,
        servicioId: servicioDe.get(f.id) ?? null,
        importe: f.saldo,
      }));
    }
    case "margen": {
      const { facturas } = await ventas();
      const egresos = (await egresosVigentes()).filter(
        (e) =>
          e.servicioId !== null &&
          (e.centroCosto as { clase: string }).clase === "proyecto",
      );
      return [
        ...facturas.map(({ valor }) => ({
          fecha: valor.fecha,
          servicioId: valor.servicioId,
          importe: importeConSigno(valor.tipo, valor.importe),
        })),
        ...egresos.map((e) => {
          const gasto = importeDe(e.importeCentavos, e.importeMoneda);
          return {
            fecha: dia(e.fecha),
            servicioId: String(e.servicioId),
            importe: restarEnMoneda(crearImporte(0n, gasto.moneda), gasto),
          };
        }),
      ];
    }
    default:
      return [];
  }
}

export type ResultadoDeResumen = {
  readonly medida: string;
  readonly definicion: string;
  readonly generadoEl: string;
  readonly filas: readonly FilaDeResumen[];
  readonly totales: readonly FilaDeResumen["valor"][];
};

export async function resumir(
  rol: Rol,
  pedido: PedidoDeResumen,
): Promise<ResultadoDeResumen> {
  const medida = validarResumen(pedido, rol);
  const servicios = await serviciosPorId();
  const hechos: Hecho[] =
    medida.nombre === "cantidad_de_servicios"
      ? [...servicios.entries()]
          .filter(([, s]) => !s.eliminado)
          .map(([id, s]) => ({
            fecha: s.fechaPedido,
            servicioId: id,
            importe: null,
          }))
      : await hechosDe(medida.nombre);
  const { filas, totales } = resumirHechos(hechos, servicios, medida, pedido);
  return {
    medida: medida.nombre,
    definicion: medida.definicion,
    generadoEl: new Date().toISOString(),
    filas,
    totales,
  };
}
