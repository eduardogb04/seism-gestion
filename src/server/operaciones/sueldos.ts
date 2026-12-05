/**
 * Operaciones de Sueldos (R13). Solo administradores: cada una lo exige de
 * nuevo con el rol del llamador. Los rechazos que explica `ErrorDeSueldos`
 * salen como rechazo del campo `_` (o del campo que corresponda a la pantalla).
 */

import { z } from "zod";
import { periodoDePantalla } from "../periodo.ts";
import {
  ErrorDeSueldos,
  guardarCargasYPago,
  guardarNeto,
  leerLiquidacion,
  liquidarMes,
  registrar,
  volverABorrador,
} from "../sueldos.ts";
import {
  ESQUEMA_DE_MES,
  exigirAdministrador,
  jsonPlano,
  rechazoDeMensaje,
} from "./ayudas.ts";
import {
  definirOperacion,
  type Operacion,
  RechazoPorCampos,
} from "./operacion.ts";

const ID = z.string().max(64);
const TIPO = z.enum(["mensual", "sac"]);
/** El mes lo valida el caso de uso, con su mensaje. */
const MES = z.string().max(10);

/** Lo que `ErrorDeSueldos` le dice a la persona sale como rechazo; el resto sigue de largo. */
async function conMensaje<T>(trabajo: () => Promise<T>): Promise<T> {
  try {
    return await trabajo();
  } catch (error) {
    if (error instanceof ErrorDeSueldos) {
      throw rechazoDeMensaje(error.message);
    }
    throw error;
  }
}

export const liquidarElMes = definirOperacion({
  nombre: "sueldos.liquidar_mes",
  descripcion:
    "Arma el borrador de la liquidación de un mes (aaaa-mm), mensual o SAC, copiando personas y netos de la última registrada del mismo tipo. Solo para administradores.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({ periodo: MES, tipo: TIPO }).strict(),
  async ejecutar(llamador, { periodo, tipo }) {
    exigirAdministrador(llamador);
    await conMensaje(() => liquidarMes(llamador.actor, periodo, tipo));
    return { ok: true as const };
  },
});

export const registrarLiquidacion = definirOperacion({
  nombre: "sueldos.registrar_liquidacion",
  descripcion:
    "Registra una liquidación en borrador: crea los egresos agregados de sueldos y de cargas sociales, sin nombres. Solo para administradores.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({ liquidacionId: ID }).strict(),
  async ejecutar(llamador, { liquidacionId }) {
    exigirAdministrador(llamador);
    await conMensaje(() => registrar(llamador.actor, liquidacionId));
    return { ok: true as const };
  },
});

export const volverALiquidacionBorrador = definirOperacion({
  nombre: "sueldos.volver_a_borrador",
  descripcion:
    "Vuelve a borrador una liquidación registrada y da de baja sus egresos. No se puede si alguno ya tiene pagos. Solo para administradores.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({ liquidacionId: ID }).strict(),
  async ejecutar(llamador, { liquidacionId }) {
    exigirAdministrador(llamador);
    await conMensaje(() => volverABorrador(llamador.actor, liquidacionId));
    return { ok: true as const };
  },
});

export const guardarCargasDelMes = definirOperacion({
  nombre: "sueldos.guardar_cargas_del_mes",
  descripcion:
    "Guarda en una liquidación en borrador las cargas del mes (importe en pesos), su vencimiento y la fecha de pago de los sueldos (aaaa-mm-dd). Solo para administradores.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      liquidacionId: ID,
      cargas: z.string().max(30),
      vencimientoCargas: z.string().max(10),
      fechaPago: z.string().max(10),
    })
    .strict(),
  async ejecutar(llamador, { liquidacionId, ...datos }) {
    exigirAdministrador(llamador);
    await conMensaje(() =>
      guardarCargasYPago(llamador.actor, liquidacionId, datos),
    );
    return { ok: true as const };
  },
});

export const guardarNetoDePersona = definirOperacion({
  nombre: "sueldos.guardar_neto_de_persona",
  descripcion:
    "Guarda el neto de una persona en una liquidación en borrador (importe en pesos); vacío lo quita. Solo para administradores.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({ liquidacionId: ID, personalId: ID, neto: z.string().max(30) })
    .strict(),
  async ejecutar(llamador, { liquidacionId, personalId, neto }) {
    exigirAdministrador(llamador);
    try {
      await guardarNeto(llamador.actor, liquidacionId, personalId, neto);
    } catch (error) {
      if (error instanceof ErrorDeSueldos) {
        throw new RechazoPorCampos({ neto: error.message });
      }
      throw error;
    }
    return { ok: true as const };
  },
});

export const verMesDeSueldos = definirOperacion({
  nombre: "sueldos.ver_mes",
  descripcion:
    "Muestra la liquidación de un mes (aaaa-mm; por defecto el actual), mensual o SAC: estado, neto de cada persona, total, cargas y fechas. Devuelve null si no hay liquidación. Solo para administradores.",
  tipo: "lectura",
  usaIa: false,
  entrada: z
    .object({ mes: ESQUEMA_DE_MES.optional(), tipo: TIPO.optional() })
    .strict(),
  async ejecutar(llamador, { mes, tipo }) {
    exigirAdministrador(llamador);
    const periodo = mes ?? periodoDePantalla({}, "este-mes").hoy;
    return jsonPlano(await leerLiquidacion(periodo, tipo ?? "mensual"));
  },
});

export const OPERACIONES_DE_SUELDOS: readonly Operacion[] = [
  liquidarElMes,
  registrarLiquidacion,
  volverALiquidacionBorrador,
  guardarCargasDelMes,
  guardarNetoDePersona,
  verMesDeSueldos,
];
