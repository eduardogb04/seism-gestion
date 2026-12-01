/**
 * Armar la propuesta de una acción de «hacer» (A2). **No escribe nada**: lee
 * de la base lo que el modelo nombró, comprueba que sea coherente (que el
 * servicio exista, que el hito sea de ese servicio, que la persona pueda) y
 * arma la ficha de confirmación **con datos de la base, no con el texto del
 * modelo**. El mismo control se repite al confirmar, justo antes de escribir.
 */

import {
  admiteCarga,
  type EstadoServicio,
} from "../../dominio/servicios/estados.ts";
import type {
  ArgumentosDeRecordatorio,
  ArgumentosDeTildarHito,
  Persona,
  PreparacionDeAccion,
} from "../../puertos/asistente.ts";
import { ROLES_QUE_ESCRIBEN_SERVICIOS } from "../servicios/servicios.ts";

/** Lo que hace falta leer de la base para proponer tildar un hito. */
export type LectorDeHitos = {
  servicioPorCodigo(codigo: string): Promise<{
    readonly id: string;
    readonly codigo: string;
    readonly titulo: string;
    readonly cliente: string;
    readonly etapa: EstadoServicio;
  } | null>;
  /** El hito vigente (no dado de baja) con ese id, o `null`. */
  hitoPorId(id: string): Promise<{
    readonly id: string;
    readonly servicioId: string;
    readonly texto: string;
    readonly realizado: boolean;
  } | null>;
};

const SIN_PERMISO = "No tenés permiso para cambiar servicios.";

/** El hito se tilda o destilda, y la ficha dice qué hito, de qué servicio y de qué cliente (de la base). */
export async function prepararTildarHito(
  lector: LectorDeHitos,
  persona: Persona,
  argumentos: ArgumentosDeTildarHito,
): Promise<PreparacionDeAccion> {
  if (!ROLES_QUE_ESCRIBEN_SERVICIOS.some((rol) => rol === persona.rol)) {
    return { ok: false, motivo: SIN_PERMISO };
  }
  const servicio = await lector.servicioPorCodigo(argumentos.servicio);
  if (servicio === null) {
    return { ok: false, motivo: "No existe ese servicio." };
  }
  if (!admiteCarga(servicio.etapa, "tildarHito")) {
    return {
      ok: false,
      motivo:
        "Ese servicio no está en ejecución: en esa etapa no se tildan hitos.",
    };
  }
  const hito = await lector.hitoPorId(argumentos.hitoId);
  if (hito === null || hito.servicioId !== servicio.id) {
    return { ok: false, motivo: "Ese hito no es de ese servicio." };
  }
  if (hito.realizado === argumentos.cumplido) {
    return {
      ok: false,
      motivo: argumentos.cumplido
        ? "Ese hito ya está tildado."
        : "Ese hito ya está sin tildar.",
    };
  }
  return {
    ok: true,
    ficha: {
      titulo: `${argumentos.cumplido ? "Tildar" : "Destildar"} hito «${hito.texto}»`,
      lineas: [`${servicio.codigo} · ${servicio.cliente}`, servicio.titulo],
    },
    argumentos: {
      servicioId: servicio.id,
      codigo: servicio.codigo,
      hitoId: hito.id,
      cumplido: argumentos.cumplido,
    },
  };
}

/** `aaaa-mm-dd` de hoy (hora de Argentina): lo da quien llama, desde el reloj. */
export type HoyEnArgentina = {
  /** `aaaa-mm-dd`. */
  readonly fecha: string;
};

const MAXIMO_DE_DIAS_A_FUTURO = 366 * 2;

function diasDesde(origen: string, destino: string): number {
  const [a1, m1, d1] = origen.split("-").map(Number);
  const [a2, m2, d2] = destino.split("-").map(Number);
  const aDias = (a: number, m: number, d: number) =>
    Math.floor(Date.UTC(a, m - 1, d) / 86_400_000);
  return aDias(a2 ?? 0, m2 ?? 1, d2 ?? 1) - aDias(a1 ?? 0, m1 ?? 1, d1 ?? 1);
}

function conBarras(fecha: string): string {
  const [anio, mes, dia] = fecha.split("-");
  return `${dia}/${mes}/${anio}`;
}

/** Un recordatorio propio, para hoy o más adelante (hasta dos años). */
export function prepararRecordatorio(
  persona: Persona,
  argumentos: ArgumentosDeRecordatorio,
  hoy: HoyEnArgentina,
  diaDeLaSemana: string,
): PreparacionDeAccion {
  const distancia = diasDesde(hoy.fecha, argumentos.fecha);
  if (distancia < 0) {
    return { ok: false, motivo: "Esa fecha ya pasó." };
  }
  if (distancia > MAXIMO_DE_DIAS_A_FUTURO) {
    return { ok: false, motivo: "Esa fecha está demasiado lejos." };
  }
  return {
    ok: true,
    ficha: {
      titulo: `Recordatorio «${argumentos.titulo}»`,
      lineas: [
        `${diaDeLaSemana} ${conBarras(argumentos.fecha)}${argumentos.hora === null ? "" : ` · ${argumentos.hora}`}`,
        argumentos.paraTodos ? "Lo ve todo el equipo" : "Solo para vos",
      ],
    },
    argumentos: {
      usuarioId: persona.usuarioId,
      titulo: argumentos.titulo,
      fecha: argumentos.fecha,
      hora: argumentos.hora,
      paraTodos: argumentos.paraTodos,
    },
  };
}
