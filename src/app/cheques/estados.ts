import type { EstadoCheque } from "../../dominio/bancos/cheques.ts";

export const ESTADOS_RECIBIDOS = [
  "en_cartera",
  "depositado",
  "acreditado",
  "endosado",
  "rechazado",
] as const;
export const ESTADOS_EMITIDOS = ["a_debitar", "debitado", "anulado"] as const;

export const NOMBRE_ESTADO: Readonly<Record<EstadoCheque, string>> = {
  en_cartera: "En cartera",
  depositado: "Depositado",
  acreditado: "Acreditado",
  endosado: "Endosado",
  rechazado: "Rechazado",
  a_debitar: "A debitar",
  debitado: "Debitado",
  anulado: "Anulado",
};
