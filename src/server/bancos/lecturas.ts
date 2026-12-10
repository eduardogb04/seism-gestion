import type { Cuenta } from "../../adaptadores/prisma/generado/client.ts";
import { crearRelojSistema } from "../../adaptadores/reloj/sistema.ts";
import { proponerConciliaciones } from "../../dominio/bancos/conciliacion.ts";
import {
  type Asiento,
  armarLibro,
  centavosDeCobro,
  type Rango,
  saldoAFecha,
} from "../../dominio/bancos/libro.ts";
import { formatearISO } from "../../dominio/compartido/reloj.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import {
  aDia,
  aFecha,
  type BaseBancos,
  cuentaBancaria,
  cuentaVigente,
  diaAnterior,
} from "./comun.ts";

const vigente = { eliminadoEn: null };
export const CLASE_MOVIMIENTO: Readonly<Record<string, string>> = {
  transferencia: "Transferencia",
  aporte_socio: "Aporte de socio",
  retiro_socio: "Retiro de socio",
  interes: "Interés",
  ajuste: "Ajuste",
};

export type RegistroBancario = Asiento & {
  readonly clase: string;
  readonly registro: string;
  readonly origenId: string;
  readonly moneda: string;
  readonly concepto: string;
  readonly enlace: string;
  readonly categoria: string;
  readonly cambio: string | null;
};

export const hoyBancario = () =>
  formatearISO(crearRelojSistema().ahora()).slice(0, 10);

export function inicialDe(
  cuenta: Pick<Cuenta, "saldoInicialFecha" | "saldoInicialCentavos">,
) {
  return cuenta.saldoInicialFecha === null ||
    cuenta.saldoInicialCentavos === null
    ? null
    : {
        fecha: aDia(cuenta.saldoInicialFecha),
        centavos: cuenta.saldoInicialCentavos,
      };
}

function cambioEfectivo(salida: bigint, entrada: bigint): string {
  const escala = 1_000_000n;
  const valor = (entrada * escala + salida / 2n) / salida;
  return `${valor / escala},${
    String(valor % escala)
      .padStart(6, "0")
      .replace(/0+$/, "") || "0"
  }`;
}

export async function registrosBancarios(
  tx: BaseBancos,
  cuentas: readonly string[],
  hasta?: string,
  seleccion?: readonly string[],
): Promise<RegistroBancario[]> {
  const cuentaId = { in: [...cuentas] };
  const fecha = hasta === undefined ? {} : { lt: aFecha(hasta) };
  const ids = (tipo: string) =>
    seleccion === undefined
      ? {}
      : {
          id: {
            in: seleccion
              .filter((clave) => clave.startsWith(`${tipo}:`))
              .map((clave) => clave.slice(tipo.length + 1)),
          },
        };
  // En serie: dentro de una transacción, pg no admite consultas en paralelo.
  const pagos = await tx.pago.findMany({
    where: { ...vigente, cuentaId, fecha, ...ids("pago"), egreso: vigente },
    include: {
      egreso: { include: { centroCosto: true } },
      cheques: {
        where: { direccion: "emitido", eliminadoEn: null },
        select: { fechaPago: true },
        take: 1,
      },
    },
  });
  const cobros = await tx.cobro.findMany({
    where: { ...vigente, cuentaId, fecha, ...ids("cobro"), factura: vigente },
    include: {
      factura: { include: { servicio: { include: { cliente: true } } } },
    },
  });
  const movimientos = await tx.movimientoCuenta.findMany({
    where: {
      ...vigente,
      ...ids("movimiento"),
      OR: [
        { cuentaSalidaId: cuentaId, fechaSalida: fecha },
        { cuentaEntradaId: cuentaId, fechaEntrada: fecha },
      ],
    },
    include: {
      cuentaSalida: { select: { nombre: true } },
      cuentaEntrada: { select: { nombre: true } },
    },
  });
  const resultado: RegistroBancario[] = [];
  for (const p of pagos) {
    const registro = `pago:${p.id}`;
    resultado.push({
      id: registro,
      registro,
      origenId: p.id,
      clase: "pago",
      cuentaId: p.cuentaId,
      centavos: -p.salidaCentavos,
      moneda: p.salidaMoneda,
      fecha: aDia(p.fecha),
      ...(p.cheques[0] === undefined
        ? {}
        : { fechaParaProponer: aDia(p.cheques[0].fechaPago) }),
      concepto: p.egreso.concepto,
      enlace: `/egresos/${p.egresoId}`,
      categoria: p.egreso.centroCosto.nombre,
      cambio: null,
    });
  }
  for (const c of cobros) {
    const registro = `cobro:${c.id}`;
    const cliente = c.factura.servicio.cliente.razonSocial;
    resultado.push({
      id: registro,
      registro,
      origenId: c.id,
      clase: "cobro",
      cuentaId: c.cuentaId,
      centavos: centavosDeCobro(c),
      moneda: c.entradaMoneda,
      fecha: aDia(c.fecha),
      concepto: `Factura ${c.factura.numero} · ${cliente}`,
      enlace: `/servicios/facturas/${c.facturaId}`,
      categoria: cliente,
      cambio: null,
    });
  }
  const elegidas = new Set(cuentas);
  for (const m of movimientos) {
    const registro = `movimiento:${m.id}`;
    const clase = CLASE_MOVIMIENTO[m.clase] ?? m.clase;
    const cambio =
      m.entradaCentavos !== null &&
      m.salidaCentavos !== null &&
      m.entradaMoneda !== m.salidaMoneda
        ? `${cambioEfectivo(m.salidaCentavos, m.entradaCentavos)} ${m.entradaMoneda} por ${m.salidaMoneda}`
        : null;
    const puntas = [
      {
        cuenta: m.cuentaSalidaId,
        fecha: m.fechaSalida,
        centavos: m.salidaCentavos === null ? null : -m.salidaCentavos,
        moneda: m.salidaMoneda,
        contraparte: m.cuentaEntrada?.nombre,
      },
      {
        cuenta: m.cuentaEntradaId,
        fecha: m.fechaEntrada,
        centavos: m.entradaCentavos,
        moneda: m.entradaMoneda,
        contraparte: m.cuentaSalida?.nombre,
      },
    ];
    for (const punta of puntas) {
      if (
        punta.cuenta === null ||
        punta.fecha === null ||
        punta.centavos === null ||
        punta.moneda === null ||
        !elegidas.has(punta.cuenta)
      )
        continue;
      const fechaPunta = aDia(punta.fecha);
      if (hasta !== undefined && fechaPunta >= hasta) continue;
      resultado.push({
        id: registro,
        registro,
        origenId: m.id,
        clase: m.clase,
        cuentaId: punta.cuenta,
        centavos: punta.centavos,
        moneda: punta.moneda,
        fecha: fechaPunta,
        cambio,
        concepto: [clase, punta.contraparte, m.motivo]
          .filter(Boolean)
          .join(" · "),
        enlace: `/catalogo/cuentas/${punta.cuenta}?movimiento=${m.id}`,
        categoria: clase,
      });
    }
  }
  return resultado.sort(
    (a, b) => a.fecha.localeCompare(b.fecha) || a.id.localeCompare(b.id),
  );
}

export async function saldosHoy(
  ids: readonly string[],
  hoy = hoyBancario(),
  prisma: BaseBancos = armado().prisma,
) {
  if (ids.length === 0) return {};
  const cuentas = await prisma.cuenta.findMany({
    where: { id: { in: [...ids] }, ...vigente },
  });
  const registros = await registrosBancarios(prisma, ids);
  return Object.fromEntries(
    cuentas.map((cuenta) => [
      cuenta.id,
      {
        moneda: cuenta.moneda,
        centavos: saldoAFecha(
          inicialDe(cuenta),
          registros.filter(
            (r) => r.cuentaId === cuenta.id && r.moneda === cuenta.moneda,
          ),
          hoy,
        ),
      },
    ]),
  );
}

export async function libroDeCuenta(cuentaId: string, rango: Rango) {
  const prisma = armado().prisma;
  const cuenta = await cuentaVigente(prisma, cuentaId);
  const registros = (
    await registrosBancarios(prisma, [cuenta.id], rango.hasta)
  ).filter((r) => r.moneda === cuenta.moneda);
  const inicial = inicialDe(cuenta);
  return {
    moneda: cuenta.moneda,
    inicial,
    apertura: saldoAFecha(inicial, registros, diaAnterior(rango.desde)),
    cierre: saldoAFecha(inicial, registros, diaAnterior(rango.hasta)),
    filas: armarLibro(inicial, registros, rango),
  };
}

export async function conciliacionDeCuenta(cuentaId: string) {
  const prisma = armado().prisma;
  const cuenta = await cuentaBancaria(prisma, cuentaId);
  const [lineas, registros, grupos, lote] = await Promise.all([
    prisma.extractoLinea.findMany({
      where: { cuentaId, ...vigente },
      orderBy: [{ fecha: "asc" }, { loteId: "asc" }, { fila: "asc" }],
    }),
    registrosBancarios(prisma, [cuentaId]),
    prisma.conciliacion.findMany({
      where: { cuentaId, ...vigente },
      include: { vinculos: true },
      orderBy: [{ creadoEn: "desc" }, { id: "desc" }],
    }),
    prisma.loteExtracto.findFirst({
      where: { cuentaId },
      orderBy: [{ creadoEn: "desc" }, { id: "desc" }],
    }),
  ]);
  const vinculos = grupos.flatMap((g) => g.vinculos);
  const vinculadas = new Set(vinculos.map((v) => v.lineaId));
  const vinculados = new Set(vinculos.map((v) => v.registro));
  const banco = lineas.map((l) => ({
    id: l.id,
    cuentaId: l.cuentaId,
    loteId: l.loteId,
    fila: l.fila,
    fecha: aDia(l.fecha),
    centavos: l.importeCentavos,
    moneda: l.moneda,
    descripcion: l.descripcion,
    saldoCentavos: l.saldoCentavos,
    referencia: l.referencia,
    motivo: l.motivo,
    estado: vinculadas.has(l.id) ? "conciliada" : l.estado,
  }));
  const pendientes = banco.filter(
    (l) => l.estado === "pendiente" && l.moneda === cuenta.moneda,
  );
  const disponibles = registros.filter(
    (r) => !vinculados.has(r.id) && r.moneda === cuenta.moneda,
  );
  const delLote =
    lote === null
      ? []
      : banco.filter((l) => l.loteId === lote.id && l.moneda === cuenta.moneda);
  const desde = delLote[0]?.fecha;
  const hasta = delLote.at(-1)?.fecha;
  const rango =
    lote?.completo && desde !== undefined && hasta !== undefined
      ? { desde, hasta }
      : null;
  const ausentes =
    rango === null
      ? []
      : disponibles.filter(
          (r) => r.fecha >= rango.desde && r.fecha <= rango.hasta,
        );
  const porFila = [...delLote].sort((a, b) => a.fila - b.fila);
  const primero = porFila[0];
  const ultimo = porFila.at(-1);
  const descendente =
    primero !== undefined &&
    ultimo !== undefined &&
    primero.fecha > ultimo.fecha;
  const saldosDeCierre = porFila.filter(
    (l) => l.fecha === rango?.hasta && l.saldoCentavos !== null,
  );
  const ultimaConSaldo = descendente
    ? saldosDeCierre[0]
    : saldosDeCierre.at(-1);
  const libro =
    rango === null
      ? null
      : saldoAFecha(
          inicialDe(cuenta),
          registros.filter((r) => r.moneda === cuenta.moneda),
          rango.hasta,
        );
  const control =
    ultimaConSaldo?.saldoCentavos == null || rango === null
      ? null
      : {
          fecha: rango.hasta,
          banco: ultimaConSaldo.saldoCentavos,
          libro,
          pendientes: delLote
            .filter((l) => l.estado === "pendiente")
            .reduce((n, l) => n + l.centavos, 0n),
          ausentes: ausentes.reduce((n, r) => n + r.centavos, 0n),
        };
  return {
    moneda: cuenta.moneda,
    banco,
    disponibles,
    rango,
    control,
    ausentes: ausentes.map((r) => r.id),
    propuestas: proponerConciliaciones(pendientes, disponibles),
    grupos: grupos.map((g) => ({
      id: g.id,
      fecha: aDia(g.creadoEn),
      lineas: banco.filter((l) => g.vinculos.some((v) => v.lineaId === l.id)),
      registros: registros.filter((r) =>
        g.vinculos.some((v) => v.registro === r.id),
      ),
    })),
  };
}
