import { z } from "zod";
import { parsearImporteBancario } from "../../dominio/bancos/extracto.ts";
import type { Actor } from "../../dominio/compartido/actor.ts";
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import {
  exigirAdministrador,
  rechazoDeMensaje,
} from "../operaciones/ayudas.ts";
import type { Llamador } from "../operaciones/operacion.ts";
import {
  actualizado,
  aDia,
  aFecha,
  auditar,
  type BaseBancos,
  bloquearCuentas,
  CLASES,
  creado,
  cuentaActiva,
  cuentaVigente,
  DIA_BANCARIO,
  ID_BANCARIO,
  vinculacionVigente,
} from "./comun.ts";
import { conciliarEn, lineaPendiente } from "./conciliaciones.ts";

export const ENTRADA_MOVIMIENTO = z
  .object({
    cuentaId: ID_BANCARIO,
    clase: z.enum(CLASES),
    fecha: DIA_BANCARIO,
    importe: z.string().max(32),
    sentido: z.enum(["entrada", "salida"]).optional(),
    motivo: z.string().trim().max(500).optional(),
    otraCuentaId: ID_BANCARIO.optional(),
    fechaOtra: DIA_BANCARIO.optional(),
    importeOtro: z.string().max(32).optional(),
    lineaId: ID_BANCARIO.optional(),
  })
  .strict();

type Movimiento = z.output<typeof ENTRADA_MOVIMIENTO>;

export async function guardarSaldoInicial(
  actor: Actor,
  cuentaId: string,
  fecha: string,
  importe: string,
) {
  const centavos = parsearImporteBancario(importe, ",");
  if (centavos === null)
    throw rechazoDeMensaje("Ingresá un saldo válido con coma decimal.");
  return armado().prisma.$transaction(async (tx) => {
    await bloquearCuentas(tx, [cuentaId]);
    const cuenta = await cuentaVigente(tx, cuentaId);
    const autoria = actualizado(actor);
    await tx.cuenta.update({
      where: { id: cuentaId },
      data: {
        ...autoria,
        saldoInicialFecha: aFecha(fecha),
        saldoInicialCentavos: centavos,
      },
    });
    await auditar(
      tx,
      actor,
      "Cuenta",
      cuentaId,
      "actualizar",
      autoria.actualizadoEn,
      {
        antes: {
          saldoInicialFecha:
            cuenta.saldoInicialFecha && aDia(cuenta.saldoInicialFecha),
          saldoInicialCentavos: cuenta.saldoInicialCentavos?.toString() ?? null,
        },
        despues: {
          saldoInicialFecha: fecha,
          saldoInicialCentavos: String(centavos),
        },
      },
    );
    return { ok: true };
  });
}

export async function registrarMovimiento(
  llamador: Llamador,
  datos: Movimiento,
) {
  if (datos.clase === "ajuste") exigirAdministrador(llamador);
  return armado().prisma.$transaction((tx) =>
    registrarMovimientoEn(tx, llamador.actor, datos),
  );
}

export async function registrarMovimientoEn(
  tx: BaseBancos,
  actor: Actor,
  datos: Movimiento,
) {
  const { cuentaId, clase, otraCuentaId, lineaId } = datos;
  const transferencia = clase === "transferencia";
  if ((transferencia || clase === "ajuste") && datos.sentido === undefined)
    throw rechazoDeMensaje("Indicá si la plata entra o sale de esta cuenta.");
  if (clase === "ajuste") {
    if (!datos.motivo) throw rechazoDeMensaje("Escribí el motivo del ajuste.");
  }
  if (transferencia && (!otraCuentaId || otraCuentaId === cuentaId))
    throw rechazoDeMensaje("Elegí otra cuenta para la transferencia.");
  const centavos = parsearImporteBancario(datos.importe, ",");
  if (centavos === null || centavos <= 0n)
    throw rechazoDeMensaje("Ingresá un importe positivo con coma decimal.");
  const otraId = transferencia ? otraCuentaId : undefined;
  await bloquearCuentas(
    tx,
    otraId === undefined ? [cuentaId] : [cuentaId, otraId],
  );
  const cuenta = await cuentaActiva(tx, cuentaId);
  const otra = otraId === undefined ? null : await cuentaActiva(tx, otraId);
  const linea =
    lineaId === undefined ? null : await lineaPendiente(tx, cuentaId, lineaId);
  const esSalida =
    transferencia || clase === "ajuste"
      ? datos.sentido === "salida"
      : clase === "retiro_socio";
  if (
    linea !== null &&
    (linea.moneda !== cuenta.moneda ||
      linea.importeCentavos !== (esSalida ? -centavos : centavos))
  ) {
    throw rechazoDeMensaje(
      "El movimiento tiene que coincidir con el importe y sentido de la línea.",
    );
  }
  const mismoImporte = cuenta.moneda === otra?.moneda;
  const importeOtro = mismoImporte
    ? centavos
    : parsearImporteBancario(datos.importeOtro ?? "", ",");
  if (
    otra !== null &&
    (importeOtro === null || importeOtro <= 0n || datos.fechaOtra === undefined)
  ) {
    throw rechazoDeMensaje("Completá la fecha y el importe de la otra cuenta.");
  }
  const punta = {
    id: cuentaId,
    centavos,
    moneda: cuenta.moneda,
    fecha: aFecha(datos.fecha),
  };
  const contraparte =
    otra === null || importeOtro === null || datos.fechaOtra === undefined
      ? null
      : {
          id: otra.id,
          centavos: importeOtro,
          moneda: otra.moneda,
          fecha: aFecha(datos.fechaOtra),
        };
  const salida = esSalida ? punta : contraparte;
  const entrada = esSalida ? contraparte : punta;
  const autoria = creado(actor);
  const movimiento = await tx.movimientoCuenta.create({
    data: {
      ...autoria,
      clase,
      motivo: datos.motivo ?? "",
      cuentaSalidaId: salida?.id ?? null,
      salidaCentavos: salida?.centavos ?? null,
      salidaMoneda: salida?.moneda ?? null,
      fechaSalida: salida?.fecha ?? null,
      cuentaEntradaId: entrada?.id ?? null,
      entradaCentavos: entrada?.centavos ?? null,
      entradaMoneda: entrada?.moneda ?? null,
      fechaEntrada: entrada?.fecha ?? null,
    },
  });
  const foto = (p: typeof punta | null) =>
    p === null
      ? null
      : { ...p, centavos: String(p.centavos), fecha: aDia(p.fecha) };
  await auditar(
    tx,
    actor,
    "MovimientoCuenta",
    movimiento.id,
    "crear",
    autoria.creadoEn,
    {
      despues: {
        clase,
        motivo: movimiento.motivo,
        salida: foto(salida),
        entrada: foto(entrada),
      },
    },
  );
  if (linea !== null)
    await conciliarEn(
      tx,
      actor,
      cuentaId,
      cuenta.moneda,
      [linea.id],
      [`movimiento:${movimiento.id}`],
    );
  return { id: movimiento.id };
}

export async function anularMovimiento(
  llamador: Llamador,
  cuentaId: string,
  id: string,
) {
  return armado().prisma.$transaction((tx) =>
    anularMovimientoEn(
      tx,
      llamador.actor,
      cuentaId,
      id,
      llamador.rol === "administrador",
    ),
  );
}

export async function anularMovimientoEn(
  tx: BaseBancos,
  actor: Actor,
  cuentaId: string,
  id: string,
  permiteAjuste = false,
) {
  await bloquearMovimiento(tx, id);
  const movimiento = await tx.movimientoCuenta.findFirst({
    where: {
      id,
      eliminadoEn: null,
      OR: [{ cuentaEntradaId: cuentaId }, { cuentaSalidaId: cuentaId }],
    },
  });
  if (movimiento === null)
    throw rechazoDeMensaje("El movimiento ya no está disponible.");
  if (movimiento.clase === "ajuste" && !permiteAjuste)
    throw nuevoError(catalogo.AUT_0003, {});
  if (
    movimiento.cuentaEntradaId !== null &&
    (await tx.cheque.findFirst({
      where: { depositoId: id, eliminadoEn: null },
      select: { id: true },
    })) !== null &&
    (await vinculacionVigente(
      tx,
      movimiento.cuentaEntradaId,
      `movimiento:${id}`,
    ))
  ) {
    throw rechazoDeMensaje(
      "Desconciliá la entrada del depósito antes de anularlo.",
    );
  }
  const autoria = actualizado(actor);
  const { count } = await tx.movimientoCuenta.updateMany({
    where: { id, eliminadoEn: null },
    data: {
      ...autoria,
      eliminadoEn: autoria.actualizadoEn,
      eliminadoPor: autoria.actualizadoPor,
    },
  });
  if (count !== 1) throw rechazoDeMensaje("El movimiento ya fue anulado.");
  await auditar(
    tx,
    actor,
    "MovimientoCuenta",
    id,
    "eliminar",
    autoria.actualizadoEn,
    {
      antes: { clase: movimiento.clase, motivo: movimiento.motivo },
    },
  );
  return { ok: true };
}

export async function bloquearMovimiento(tx: BaseBancos, id: string) {
  await tx.$queryRaw`SELECT 1 FROM movimientos_cuenta WHERE id = ${id}::uuid FOR UPDATE`;
}
