import { diaDeLaSemana } from "../asistente/fechas.ts";
import {
  crearImporte,
  type Importe,
  type Moneda,
} from "../compartido/importe.ts";
import {
  type FechaHora,
  formatearISO,
  parsearISO,
  sumarDias,
  sumarMeses,
} from "../compartido/reloj.ts";
import {
  periodosHastaHoy,
  type VigenciaDeGasto,
  vencimientoDelPeriodo,
} from "../gastos-recurrentes/periodos.ts";
import { type CobroDeHito, montoDeHito } from "../servicios/hitos-cobrables.ts";
import { conceptoDeSueldos } from "../sueldos/egresos.ts";

type Referencia = {
  readonly id: string;
  readonly concepto: string;
  readonly contraparte: string;
  readonly enlace: string;
};

type Fechado = Referencia & { readonly fecha: string };
type ConImporte = Fechado & { readonly importe: Importe<Moneda> };
type Pendiente = ConImporte & { readonly origen: "factura" | "egreso" };
type Cuota = ConImporte & { readonly diasDePago: number | null };
type Hito = Referencia & {
  readonly fechaEstimada: string | null;
  readonly cobro: CobroDeHito | null;
  readonly orden: Importe<Moneda>;
};
type Recurrente = Referencia &
  VigenciaDeGasto & {
    readonly importe: Importe<Moneda>;
    readonly diaDeVencimiento: number;
    readonly estimado: boolean;
    readonly generados: readonly string[];
  };
type Sueldos = {
  readonly netoCentavos: bigint;
  readonly diaHabitual: number | null;
  readonly periodosRegistrados: readonly string[];
};
type Obligacion = Fechado & {
  readonly importe: Importe<Moneda> | null;
  readonly monedaSinImporte: Moneda;
};

export type DatosDeProyeccion = {
  readonly saldos: readonly Importe<Moneda>[];
  readonly pendientes: readonly Pendiente[];
  readonly cuotas: readonly Cuota[];
  readonly hitos: readonly Hito[];
  readonly recurrentes: readonly Recurrente[];
  readonly sueldos: Sueldos | null;
  readonly obligaciones: readonly Obligacion[];
};

export const ORIGENES = {
  factura: "Factura",
  cuota: "Cuota",
  hito: "Hito",
  egreso: "Egreso",
  recurrente: "Gasto recurrente",
  sueldos: "Sueldos",
  obligacion: "Obligación fiscal",
} as const;

export type ItemProyectado = ConImporte & {
  readonly origen: keyof typeof ORIGENES;
  readonly sentido: "entrada" | "salida";
  readonly marca:
    | "vencida"
    | "vencido"
    | "a facturar"
    | "hito"
    | "estimado"
    | null;
};

const diaISO = (fecha: FechaHora) => formatearISO(fecha).slice(0, 10);
const DOMINGO = [
  "domingo",
  "sábado",
  "viernes",
  "jueves",
  "miércoles",
  "martes",
  "lunes",
];
const SEMANAS = 13;
const diasAlDomingo = (fecha: FechaHora) =>
  DOMINGO.indexOf(diaDeLaSemana(fecha.anio, fecha.mes, fecha.dia));

function sumarDiasAlDia(dia: string, dias: number): string | null {
  const leido = parsearISO(`${dia}T00:00:00.000`);
  return leido.ok ? diaISO(sumarDias(leido.fechaHora, dias)) : null;
}

function rangosSemanales(hoy: FechaHora) {
  const alDomingo = diasAlDomingo(hoy);
  return Array.from({ length: SEMANAS }, (_, semana) => ({
    desde:
      semana === 0
        ? diaISO(hoy)
        : diaISO(sumarDias(hoy, alDomingo + 7 * semana - 6)),
    hasta: diaISO(sumarDias(hoy, alDomingo + 7 * semana)),
  }));
}

export function cierreDeProyeccion(hoy: FechaHora): string {
  return diaISO(sumarDias(hoy, diasAlDomingo(hoy) + 7 * (SEMANAS - 1)));
}

function estimarSueldos(
  hoy: FechaHora,
  hasta: string,
  datos: Sueldos,
): ItemProyectado[] {
  const items: ItemProyectado[] = [];
  for (let n = 0; ; n += 1) {
    const mes = diaISO(sumarMeses(hoy, n)).slice(0, 7);
    if (mes > hasta.slice(0, 7)) break;
    const periodo = diaISO(sumarMeses(hoy, n - 1)).slice(0, 7);
    if (datos.periodosRegistrados.includes(periodo)) continue;
    items.push({
      id: periodo,
      fecha: vencimientoDelPeriodo(mes, datos.diaHabitual ?? 5),
      concepto: conceptoDeSueldos(periodo, "mensual"),
      contraparte: "Personal",
      enlace: `/sueldos?mes=${periodo}&tipo=mensual`,
      importe: crearImporte(datos.netoCentavos, "ARS"),
      origen: "sueldos",
      sentido: "salida",
      marca: "estimado",
    });
  }
  return items;
}

function ocurrenciasDe(gasto: Recurrente, hasta: string): ItemProyectado[] {
  const generados = new Set(gasto.generados);
  return periodosHastaHoy(gasto, hasta)
    .filter((periodo) => !generados.has(periodo))
    .map((periodo) => ({
      id: `${gasto.id}:${periodo}`,
      concepto: gasto.concepto,
      contraparte: gasto.contraparte,
      enlace: gasto.enlace,
      fecha: vencimientoDelPeriodo(periodo, gasto.diaDeVencimiento),
      importe: gasto.importe,
      origen: "recurrente",
      sentido: "salida",
      marca: gasto.estimado ? "estimado" : null,
    }));
}

export function proyectarCaja(
  hoy: FechaHora,
  moneda: Moneda,
  datos: DatosDeProyeccion,
) {
  const desde = diaISO(hoy);
  const hasta = cierreDeProyeccion(hoy);
  const enHorizonte = (fecha: string) => fecha >= desde && fecha <= hasta;
  const saldoHoy = datos.saldos.reduce(
    (suma, saldo) => (saldo.moneda === moneda ? suma + saldo.centavos : suma),
    0n,
  );
  const items: ItemProyectado[] = [];
  const agregar = (item: ItemProyectado) => {
    const vencido = item.marca === "vencida" || item.marca === "vencido";
    if (
      item.importe.moneda === moneda &&
      item.importe.centavos > 0n &&
      (vencido || enHorizonte(item.fecha))
    ) {
      items.push(item);
    }
  };

  for (const pendiente of datos.pendientes) {
    const entrada = pendiente.origen === "factura";
    agregar({
      ...pendiente,
      sentido: entrada ? "entrada" : "salida",
      marca: pendiente.fecha < desde ? (entrada ? "vencida" : "vencido") : null,
    });
  }
  for (const { fecha: emision, diasDePago, ...cuota } of datos.cuotas) {
    if (!enHorizonte(emision)) continue;
    const fecha = sumarDiasAlDia(emision, diasDePago ?? 30);
    if (fecha !== null)
      agregar({
        ...cuota,
        fecha,
        origen: "cuota",
        sentido: "entrada",
        marca: "a facturar",
      });
  }
  const sinFecha: Referencia[] = [];
  for (const { fechaEstimada, cobro, orden, ...hito } of datos.hitos) {
    const importe = montoDeHito(cobro, { importe: orden, de: "orden" });
    if (importe?.moneda !== moneda) continue;
    if (fechaEstimada === null) {
      sinFecha.push(hito);
    } else if (enHorizonte(fechaEstimada)) {
      const fecha = sumarDiasAlDia(fechaEstimada, 30);
      if (fecha !== null)
        agregar({
          ...hito,
          fecha,
          importe,
          origen: "hito",
          sentido: "entrada",
          marca: "hito",
        });
    }
  }
  for (const gasto of datos.recurrentes) {
    if (gasto.importe.moneda !== moneda) continue;
    for (const item of ocurrenciasDe(gasto, hasta)) agregar(item);
  }
  if (moneda === "ARS" && datos.sueldos !== null) {
    for (const item of estimarSueldos(hoy, hasta, datos.sueldos)) agregar(item);
  }
  const sinImporte: Fechado[] = [];
  for (const {
    importe,
    monedaSinImporte,
    ...obligacion
  } of datos.obligaciones) {
    if (importe !== null) {
      agregar({
        ...obligacion,
        importe,
        origen: "obligacion",
        sentido: "salida",
        marca: null,
      });
    } else if (monedaSinImporte === moneda && enHorizonte(obligacion.fecha)) {
      sinImporte.push(obligacion);
    }
  }

  items.sort((a, b) => a.fecha.localeCompare(b.fecha));
  let finAnterior = "";
  let saldo = saldoHoy;
  const semanas = rangosSemanales(hoy).map((rango) => {
    const detalle = items.filter(
      ({ fecha }) => fecha > finAnterior && fecha <= rango.hasta,
    );
    finAnterior = rango.hasta;
    let entradas = 0n;
    let salidas = 0n;
    for (const { sentido, importe } of detalle) {
      if (sentido === "entrada") entradas += importe.centavos;
      else salidas += importe.centavos;
    }
    const neto = entradas - salidas;
    saldo += neto;
    return { ...rango, entradas, salidas, neto, saldo, items: detalle };
  });

  return { moneda, desde, hasta, saldoHoy, semanas, sinFecha, sinImporte };
}

export type Proyeccion = ReturnType<typeof proyectarCaja>;
