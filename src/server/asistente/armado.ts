/**
 * El asistente armado con sus dependencias reales (A2): el caso de uso, con
 * el modelo (tope y registro de uso incluidos), el repositorio de Prisma y lo
 * que el asistente le puede pedir al sistema.
 */
import {
  type CasosUsoAsistente,
  crearAsistente,
} from "../../casos-uso/asistente/asistente.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import { crearSistemaDelAsistente } from "./sistema.ts";

let creado: CasosUsoAsistente | null = null;

export function asistente(): CasosUsoAsistente {
  if (creado === null) {
    const { ia } = armado();
    creado = crearAsistente({
      conversar: ia.conversar,
      repositorio: ia.repositorioAsistente,
      sistema: crearSistemaDelAsistente(),
      reloj: ia.reloj,
      generadorId: ia.generadorId,
    });
  }
  return creado;
}
