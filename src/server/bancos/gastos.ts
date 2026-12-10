import {
  type Escrito,
  nombreDeMoneda,
} from "../../casos-uso/abm/definicion.ts";
import { EGRESOS } from "../../casos-uso/abm/egresos.ts";
import type { ArchivoSubido } from "../../casos-uso/documentos/documentos.ts";
import type { Actor } from "../../dominio/compartido/actor.ts";
import {
  crearImporte,
  formatearMonto,
  MONEDAS,
} from "../../dominio/compartido/importe.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import { aceptado, rechazoDeMensaje } from "../operaciones/ayudas.ts";
import {
  aDia,
  type BaseBancos,
  bloquearCuentas,
  cuentaActiva,
} from "./comun.ts";
import { conciliarEn, lineaPendiente } from "./conciliaciones.ts";

export const NOTA_IMPUESTO =
  "Impuesto a los débitos y créditos: el contador puede computar una parte a cuenta de Ganancias";

async function datosDelGasto(
  tx: BaseBancos,
  cuentaId: string,
  lineaId: string,
) {
  const cuenta = await cuentaActiva(tx, cuentaId);
  const linea = await lineaPendiente(tx, cuentaId, lineaId);
  const moneda = MONEDAS.find((m) => m === cuenta.moneda);
  if (
    linea.importeCentavos >= 0n ||
    moneda === undefined ||
    linea.moneda !== moneda
  ) {
    throw rechazoDeMensaje(
      "Elegí un débito pendiente en la moneda de la cuenta.",
    );
  }
  return {
    cuenta,
    linea,
    moneda,
    nota: /25413|25\.413|DEB\/CRED/i.test(linea.descripcion)
      ? NOTA_IMPUESTO
      : "",
  };
}

export async function precargarGasto(cuentaId: string, lineaId: string) {
  const prisma = armado().prisma;
  const { cuenta, linea, moneda, nota } = await datosDelGasto(
    prisma,
    cuentaId,
    lineaId,
  );
  const [centro, proveedor] = await Promise.all([
    prisma.centroCosto.findFirst({
      where: {
        eliminadoEn: null,
        activo: true,
        nombre: { equals: "Administración", mode: "insensitive" },
      },
    }),
    prisma.proveedor.findFirst({
      where: {
        eliminadoEn: null,
        razonSocial: { equals: cuenta.nombre, mode: "insensitive" },
      },
    }),
  ]);
  const fecha = aDia(linea.fecha);
  return {
    cuenta: cuenta.nombre,
    escrito: {
      fecha,
      vencimiento: fecha,
      concepto: linea.descripcion.slice(0, 200),
      importe: formatearMonto(crearImporte(-linea.importeCentavos, moneda)),
      [nombreDeMoneda("importe")]: moneda,
      centroCostoId: centro?.id ?? "",
      proveedorId: proveedor?.id ?? "",
      observaciones: nota,
    } satisfies Escrito,
  };
}

export async function crearGasto(
  actor: Actor,
  cuentaId: string,
  lineaId: string,
  escrito: Escrito,
  archivo: ArchivoSubido | null,
) {
  const app = armado();
  return app.prisma.$transaction(async (tx) => {
    await bloquearCuentas(tx, [cuentaId]);
    const { linea, moneda, nota } = await datosDelGasto(tx, cuentaId, lineaId);
    const fecha = aDia(linea.fecha);
    const observaciones = escrito.observaciones ?? "";
    const { abm, pagos } = app.abmYPagosEn(tx);
    const { registro } = aceptado(
      await abm.crear(
        actor,
        EGRESOS,
        {
          ...escrito,
          observaciones:
            nota && !observaciones.includes(nota)
              ? [observaciones, nota].filter(Boolean).join("\n")
              : observaciones,
        },
        archivo,
      ),
    );
    const id = registro.valor.id;
    if (
      registro.valor.importe.centavos !== -linea.importeCentavos ||
      registro.valor.importe.moneda !== moneda
    ) {
      throw rechazoDeMensaje(
        "El egreso tiene que tener el mismo importe y la misma moneda que el débito del extracto.",
      );
    }
    aceptado(
      await pagos.registrarPago(actor, id, {
        fecha,
        cuentaId,
        importe: formatearMonto(registro.valor.importe),
      }),
    );
    const pago = await tx.pago.findFirstOrThrow({
      where: { egresoId: id, eliminadoEn: null },
      select: { id: true },
    });
    await conciliarEn(
      tx,
      actor,
      cuentaId,
      moneda,
      [linea.id],
      [`pago:${pago.id}`],
    );
    return { id: String(id) };
  });
}
