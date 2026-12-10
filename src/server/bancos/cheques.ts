import {
  actualizarCheque,
  bloquearCheque,
  estadoPorVinculos,
  VINCULOS_CHEQUE,
} from "../../adaptadores/prisma/cheques.ts";
import {
  type EstadoCheque,
  venceParaDepositar,
} from "../../dominio/bancos/cheques.ts";
import type { Actor } from "../../dominio/compartido/actor.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import { rechazoDeMensaje } from "../operaciones/ayudas.ts";
import {
  aDia,
  aFecha,
  type BaseBancos,
  bloquearCuentas,
  cuentaActiva,
  vinculacionVigente,
} from "./comun.ts";
import { hoyBancario } from "./lecturas.ts";
import {
  anularMovimientoEn,
  bloquearMovimiento,
  registrarMovimientoEn,
} from "./movimientos.ts";

type ConsultaCheques = {
  direccion: "recibido" | "emitido";
  estados?: readonly EstadoCheque[] | undefined;
  desde?: string | undefined;
  hasta?: string | undefined;
};

const VIGENTE = { eliminadoEn: null };
const RECIBIDO = { ...VIGENTE, direccion: "recibido", cobro: VIGENTE };

async function recibido(tx: BaseBancos, id: string) {
  const cheque = await tx.cheque.findFirst({
    where: { ...RECIBIDO, id },
    include: {
      ...VINCULOS_CHEQUE,
      cobro: { include: { factura: { select: { servicioId: true } } } },
    },
  });
  if (cheque === null || cheque.cobro === null) {
    throw rechazoDeMensaje("El cheque recibido ya no está disponible.");
  }
  return { ...cheque, cobro: cheque.cobro };
}

export async function depositarCheques(
  actor: Actor,
  datos: {
    ids: readonly string[];
    cuentaBancoId: string;
    fecha: string;
    fechaAcreditacion?: string | undefined;
  },
  prisma = armado().prisma,
) {
  const { ids, cuentaBancoId, fecha, fechaAcreditacion } = datos;
  if (ids.length === 0 || new Set(ids).size !== ids.length) {
    throw rechazoDeMensaje("Elegí los cheques que querés depositar.");
  }
  if (fechaAcreditacion !== undefined && fechaAcreditacion < fecha) {
    throw rechazoDeMensaje(
      "La acreditación tiene que ser igual o posterior al depósito.",
    );
  }
  return prisma.$transaction(
    async (tx) => {
      const origenes = await tx.cheque.findMany({
        where: { ...RECIBIDO, id: { in: [...ids] } },
        select: { cobro: { select: { cuentaId: true } } },
      });
      await bloquearCuentas(tx, [
        cuentaBancoId,
        ...origenes.flatMap((c) => c.cobro?.cuentaId ?? []),
      ]);
      const banco = await cuentaActiva(tx, cuentaBancoId);
      if (banco.tipo !== "banco")
        throw rechazoDeMensaje("Elegí una cuenta bancaria.");
      for (const id of [...ids].sort()) {
        await bloquearCheque(tx, id);
        const cheque = await recibido(tx, id);
        if (estadoPorVinculos(cheque) !== "en_cartera") {
          throw rechazoDeMensaje(
            "Solo se pueden depositar cheques en cartera.",
          );
        }
        if (cheque.moneda !== banco.moneda) {
          throw rechazoDeMensaje(
            "La cuenta bancaria y los cheques tienen que tener la misma moneda.",
          );
        }
        const acreditacion = new Date(
          Math.max(aFecha(fecha).getTime(), cheque.fechaPago.getTime()),
        );
        const centavos = cheque.importeCentavos;
        const { id: depositoId } = await registrarMovimientoEn(tx, actor, {
          cuentaId: cheque.cobro.cuentaId,
          clase: "transferencia",
          sentido: "salida",
          fecha,
          importe: `${centavos / 100n},${String(centavos % 100n).padStart(2, "0")}`,
          otraCuentaId: banco.id,
          fechaOtra: fechaAcreditacion ?? aDia(acreditacion),
          motivo: `Depósito de cheque ${cheque.numero}`,
        });
        await actualizarCheque(tx, actor, id, { depositoId }, { depositoId });
      }
      return { depositados: ids.length };
    },
    { timeout: 20_000 },
  );
}

export async function marcarRechazado(
  actor: Actor,
  {
    id,
    fecha,
    motivo,
  }: {
    id: string;
    fecha: string;
    motivo: string;
  },
  {
    prisma,
    cobrosEn,
  }: Pick<ReturnType<typeof armado>, "prisma" | "cobrosEn"> = armado(),
) {
  return prisma.$transaction(async (tx) => {
    const inicial = await recibido(tx, id);
    // La anulación ordinaria toma primero el servicio y después el cheque.
    await tx.$queryRaw`SELECT 1 FROM servicios WHERE id = ${inicial.cobro.factura.servicioId}::uuid FOR UPDATE`;
    await bloquearCheque(tx, id);
    const cheque = await recibido(tx, id);
    const depositoId =
      cheque.deposito?.eliminadoEn === null ? cheque.depositoId : null;
    let entradaConciliada = false;
    if (depositoId !== null) await bloquearMovimiento(tx, depositoId);
    const deposito =
      depositoId === null
        ? null
        : await tx.movimientoCuenta.findFirst({
            where: { id: depositoId, ...VIGENTE },
          });
    if (deposito !== null) {
      entradaConciliada = await vinculacionVigente(
        tx,
        deposito.cuentaEntradaId,
        `movimiento:${deposito.id}`,
      );
    }
    const estado = estadoPorVinculos(cheque, entradaConciliada);
    if (estado === "acreditado") {
      throw rechazoDeMensaje(
        "Ya se acreditó: desconciliá el depósito primero, o registrá el rechazo con un ajuste.",
      );
    }
    if (estado === "endosado") {
      throw rechazoDeMensaje(
        "Un cheque endosado y rechazado se resuelve con un ajuste.",
      );
    }
    if (estado !== "en_cartera" && estado !== "depositado") {
      throw rechazoDeMensaje("El cheque ya fue rechazado.");
    }
    if (deposito !== null)
      await anularMovimientoEn(tx, actor, cheque.cobro.cuentaId, deposito.id);
    await actualizarCheque(
      tx,
      actor,
      id,
      { rechazadoEn: aFecha(fecha), motivoRechazo: motivo },
      { rechazadoEn: fecha, motivoRechazo: motivo },
    );
    await cobrosEn(tx).marcarAnulado(
      actor,
      cheque.cobro.id,
      `Cheque rechazado: ${motivo}`,
    );
    return { ok: true };
  });
}

export async function listarCheques(
  { direccion, estados, desde, hasta }: ConsultaCheques,
  prisma: BaseBancos = armado().prisma,
  hoy = hoyBancario(),
) {
  const cheques = await prisma.cheque.findMany({
    where: {
      ...VIGENTE,
      direccion,
      fechaPago: {
        ...(desde === undefined ? {} : { gte: aFecha(desde) }),
        ...(hasta === undefined ? {} : { lte: aFecha(hasta) }),
      },
    },
    include: {
      cobro: {
        include: {
          factura: { include: { servicio: { include: { cliente: true } } } },
        },
      },
      pago: { include: { egreso: { include: { proveedor: true } } } },
      deposito: { select: { eliminadoEn: true, cuentaEntradaId: true } },
    },
    orderBy: [{ fechaPago: "asc" }, { id: "asc" }],
  });
  const registros = cheques.flatMap((c) =>
    direccion === "recibido"
      ? c.depositoId === null
        ? []
        : [`movimiento:${c.depositoId}`]
      : c.pagoId === null
        ? []
        : [`pago:${c.pagoId}`],
  );
  const conciliados = new Set(
    (registros.length === 0
      ? []
      : await prisma.conciliacionVinculo.findMany({
          where: { registro: { in: registros }, conciliacion: VIGENTE },
          select: {
            registro: true,
            conciliacion: { select: { cuentaId: true } },
          },
        })
    ).map((v) => `${v.conciliacion.cuentaId}:${v.registro}`),
  );
  const filas = cheques
    .map((c) => {
      const estado = estadoPorVinculos(
        c,
        conciliados.has(
          `${c.deposito?.cuentaEntradaId}:movimiento:${c.depositoId}`,
        ),
        conciliados.has(`${c.pago?.cuentaId}:pago:${c.pagoId}`),
      );
      const fechaPago = aDia(c.fechaPago);
      return {
        id: c.id,
        numero: c.numero,
        formato: c.formato,
        banco: c.banco,
        cuitLibrador: c.cuitLibrador,
        fechaEmision: aDia(c.fechaEmision),
        fechaPago,
        importeCentavos: c.importeCentavos,
        moneda: c.moneda,
        cuentaId:
          direccion === "recibido" ? c.cobro?.cuentaId : c.pago?.cuentaId,
        estado,
        venceParaDepositar:
          estado === "en_cartera" && venceParaDepositar(fechaPago, hoy),
        rechazadoEn: c.rechazadoEn === null ? null : aDia(c.rechazadoEn),
        motivoRechazo: c.motivoRechazo,
        contraparte:
          direccion === "recibido"
            ? (c.cobro?.factura.servicio.cliente.razonSocial ?? null)
            : (c.pago?.egreso.proveedor?.razonSocial ?? null),
        enlace:
          c.cobro !== null
            ? `/servicios/facturas/${c.cobro.facturaId}`
            : c.pago !== null
              ? `/egresos/${c.pago.egresoId}`
              : null,
      };
    })
    .filter((c) => estados === undefined || estados.includes(c.estado));
  const porEstado = new Map<
    string,
    { estado: EstadoCheque; moneda: string; importeCentavos: bigint }
  >();
  for (const { estado, moneda, importeCentavos } of filas) {
    const clave = `${estado}:${moneda}`;
    porEstado.set(clave, {
      estado,
      moneda,
      importeCentavos:
        (porEstado.get(clave)?.importeCentavos ?? 0n) + importeCentavos,
    });
  }
  return { cheques: filas, totales: [...porEstado.values()] };
}
