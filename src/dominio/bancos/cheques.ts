import { normalizarCuit } from "../compartido/cuit.ts";
import {
  diferenciaEnDias,
  esDiaValido,
  parsearISO,
} from "../compartido/reloj.ts";

export const ESTADOS_CHEQUE = [
  "en_cartera",
  "depositado",
  "acreditado",
  "endosado",
  "rechazado",
  "a_debitar",
  "debitado",
  "anulado",
] as const;
export type EstadoCheque = (typeof ESTADOS_CHEQUE)[number];
export const FORMATOS_CHEQUE = ["fisico", "echeq"] as const;

export function estadoDeCheque(c: {
  readonly direccion: string;
  readonly pagoId: string | null;
  readonly depositoId: string | null;
  readonly rechazadoEn: unknown;
  readonly pagoVigente: boolean;
  readonly depositoVigente: boolean;
  readonly entradaConciliada: boolean;
  readonly salidaConciliada: boolean;
}): EstadoCheque {
  if (c.direccion === "emitido") {
    if (!c.pagoVigente) return "anulado";
    return c.salidaConciliada ? "debitado" : "a_debitar";
  }
  if (c.rechazadoEn != null) return "rechazado";
  if (c.pagoId !== null && c.pagoVigente) return "endosado";
  if (c.depositoId !== null && c.depositoVigente) {
    return c.entradaConciliada ? "acreditado" : "depositado";
  }
  return "en_cartera";
}

export function venceParaDepositar(fechaPago: string, hoy: string): boolean {
  const pago = parsearISO(`${fechaPago}T00:00:00.000`);
  const actual = parsearISO(`${hoy}T00:00:00.000`);
  return (
    pago.ok &&
    actual.ok &&
    diferenciaEnDias(actual.fechaHora, pago.fechaHora) >= 25
  );
}

export type DatosCheque = {
  readonly formato: (typeof FORMATOS_CHEQUE)[number];
  readonly numero: string;
  readonly banco: string | null;
  readonly cuitLibrador: string | null;
  readonly fechaEmision: string;
  readonly fechaPago: string;
};

export function traeDatosDeCheque(
  escrito: Readonly<Record<string, string | undefined>>,
) {
  return Object.entries(escrito).some(
    ([campo, valor]) => campo.startsWith("cheque") && !!valor?.trim(),
  );
}

export function leerCheque(
  escrito: Readonly<Record<string, string | undefined>>,
  fecha: string,
  bancoEmisor?: string,
): { datos: DatosCheque | null; errores: Record<string, string> } {
  const errores: Record<string, string> = {};
  const formato = escrito.chequeFormato;
  if (formato !== "fisico" && formato !== "echeq")
    errores.chequeFormato = "Elegí el formato del cheque.";
  const numero = escrito.chequeNumero?.trim() ?? "";
  if (numero.length === 0 || numero.length > 40)
    errores.chequeNumero = "Ingresá un número de hasta 40 caracteres.";
  const banco =
    bancoEmisor === undefined
      ? (escrito.chequeBanco?.trim() ?? "")
      : bancoEmisor.slice(0, 80);
  if (bancoEmisor === undefined && (banco.length === 0 || banco.length > 80))
    errores.chequeBanco = "Ingresá un banco de hasta 80 caracteres.";
  const cuit =
    bancoEmisor === undefined ? escrito.chequeCuitLibrador?.trim() : undefined;
  const cuitLibrador = cuit ? normalizarCuit(cuit) : null;
  if (cuit && cuitLibrador === null)
    errores.chequeCuitLibrador = "Ingresá un CUIT válido.";
  const fechaEmision =
    bancoEmisor === undefined
      ? escrito.chequeFechaEmision?.trim() || fecha
      : fecha;
  const fechaPago = escrito.chequeFechaPago ?? "";
  if (!esDiaValido(fechaEmision))
    errores.chequeFechaEmision = "Ingresá una fecha de emisión válida.";
  if (!esDiaValido(fechaPago) || fechaPago < fechaEmision)
    errores.chequeFechaPago =
      "Ingresá una fecha de pago igual o posterior a la emisión.";
  const datos: DatosCheque | null =
    (formato === "fisico" || formato === "echeq") &&
    Object.keys(errores).length === 0
      ? { formato, numero, banco, cuitLibrador, fechaEmision, fechaPago }
      : null;
  return { datos, errores };
}
