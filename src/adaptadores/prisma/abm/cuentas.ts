import { catalogo } from "../../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../../dominio/compartido/errores/error-sistema.ts";
import type { RepositorioAbm } from "../../../puertos/repositorios/abm.ts";
import type { Prisma } from "../generado/client.ts";
import { crearRepositorioAbmPrisma } from "./repositorio.ts";

const select = {
  id: true,
  nombre: true,
  tipo: true,
  moneda: true,
  proveedorId: true,
  observaciones: true,
  activa: true,
  creadoEn: true,
  creadoPor: true,
  actualizadoEn: true,
  actualizadoPor: true,
  eliminadoEn: true,
  eliminadoPor: true,
} as const;

export function crearRepositorioCuentasPrisma(
  tx: Prisma.TransactionClient,
): RepositorioAbm<"Cuenta"> {
  const tabla = tx.cuenta;
  const repositorio = crearRepositorioAbmPrisma<
    Prisma.CuentaGetPayload<{ select: typeof select }>
  >(tx, "Cuenta", {
    findMany: (args) => tabla.findMany({ ...args, select }),
    findFirst: (args) => tabla.findFirst({ ...args, select }),
    findUnique: (args) => tabla.findUnique({ ...args, select }),
    count: (args) => tabla.count(args),
    create: (args) =>
      tabla.create({
        ...args,
        data:
          args.data.tipo === "cartera"
            ? {
                ...args.data,
                saldoInicialCentavos: 0n,
                saldoInicialFecha: new Date("0001-01-01T00:00:00Z"),
              }
            : args.data,
      }),
    update: (args) => tabla.update(args),
  });
  return {
    ...repositorio,
    async actualizar(actor, registro, accion) {
      const { id, moneda } = registro.valor;
      await tx.$queryRaw`SELECT 1 FROM cuentas WHERE id = ${id}::uuid FOR UPDATE`;
      const actual = await tabla.findUnique({ where: { id } });
      if (
        actual !== null &&
        (actual.moneda !== moneda || accion === "eliminar")
      ) {
        const movimientos = await tx.movimientoCuenta.findFirst({
          where: {
            eliminadoEn: null,
            OR: [{ cuentaEntradaId: id }, { cuentaSalidaId: id }],
          },
          select: { id: true },
        });
        if (movimientos !== null && accion === "eliminar")
          throw nuevoError(catalogo.DOM_0049, {});
        if (actual.moneda !== moneda) {
          // En serie: dentro de una transacción, pg no admite consultas en paralelo.
          const usos: number[] = [];
          usos.push(
            await tx.pago.count({ where: { cuentaId: id, eliminadoEn: null } }),
          );
          usos.push(
            await tx.cobro.count({
              where: { cuentaId: id, eliminadoEn: null },
            }),
          );
          usos.push(await tx.loteExtracto.count({ where: { cuentaId: id } }));
          if (
            actual.saldoInicialFecha !== null ||
            movimientos !== null ||
            usos.some((n) => n > 0)
          ) {
            throw nuevoError(catalogo.DOM_0050, {});
          }
        }
      }
      return repositorio.actualizar(actor, registro, accion);
    },
  };
}
