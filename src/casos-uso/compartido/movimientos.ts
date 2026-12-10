/**
 * Lo que repiten los pagos de egresos (F2-09) y los cobros de facturas (F2-07),
 * que usan la misma regla de saldo y el mismo tipo de cambio (`saldo.ts`): los
 * mensajes que ve la persona, el paso de importe a lo que movió la cuenta, los
 * días de atraso de un vencimiento, los campos del formulario y las cuentas que
 * se pueden elegir. Cada uno aporta solo lo suyo: cómo se llama
 * la deuda y de dónde salen el importe y la cuenta.
 */

import { z } from "zod";
import type { Actor } from "../../dominio/compartido/actor.ts";
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import {
  formatearImporte,
  type Importe,
  MONEDAS,
  type Moneda,
  parsearValorTipoDeCambio,
} from "../../dominio/compartido/importe.ts";
import {
  diferenciaEnDias,
  type FechaHora,
  parsearISO,
} from "../../dominio/compartido/reloj.ts";
import {
  type CambioCargado,
  type CambioIncorrecto,
  importeEnCuenta,
  type PagoRechazado,
  type Saldo,
} from "../../dominio/compartido/saldo.ts";
import type { RegistroAbm } from "../../puertos/repositorios/abm.ts";
import type { RepositoriosEnTransaccion } from "../../puertos/repositorios/transaccion.ts";
import type { ErroresPorCampo, OpcionDeRelacion } from "../abm/abm.ts";
import {
  MENSAJE_CAMBIO_ILEGIBLE,
  MENSAJE_FUENTE_DEL_CAMBIO,
} from "../abm/cambio.ts";
import type { CampoAbm, Escrito } from "../abm/definicion.ts";

/** Cómo se nombra la deuda en los mensajes. */
export type TextosDeSaldo = {
  readonly verbo: "pagar" | "cobrar";
  /** `el egreso`, `la factura`. */
  readonly deuda: string;
  /** `del egreso`, `de la factura`. */
  readonly deLaDeuda: string;
};

/** Un día `aaaa-mm-dd` ya validado, como `FechaHora` (a medianoche). */
export function aFechaHora(dia: string): FechaHora {
  const resultado = parsearISO(`${dia}T00:00:00.000`);
  if (!resultado.ok) {
    throw nuevoError(catalogo.INF_0001, {
      motivo: "un día que ya se había validado no es una fecha",
    });
  }
  return resultado.fechaHora;
}

export function monedaDe(texto: string): Moneda {
  const moneda = MONEDAS.find((codigo) => codigo === texto);
  if (moneda === undefined) {
    throw nuevoError(catalogo.INF_0001, {
      motivo: "la base devolvió una cuenta con una moneda desconocida",
    });
  }
  return moneda;
}

export function mensajeDeSaldo(
  motivo: PagoRechazado["motivo"],
  { saldo }: Pick<Saldo<Moneda>, "saldo">,
  { verbo, deLaDeuda }: TextosDeSaldo,
): string {
  switch (motivo) {
    case "no-positivo":
      return "El importe tiene que ser mayor que cero.";
    case "supera-saldo":
      return `${catalogo.DOM_0012.codigo} · El importe supera lo que falta ${verbo}: quedan ${formatearImporte(saldo)}.`;
    case "otra-moneda":
      return `El importe no está en la moneda ${deLaDeuda}.`;
  }
}

function mensajeDeCambio(
  motivo: CambioIncorrecto["motivo"],
  moneda: Moneda,
  { deuda }: TextosDeSaldo,
): string {
  return motivo === "falta"
    ? `${catalogo.DOM_0013.codigo} · Cargá el tipo de cambio del día: la cuenta es de otra moneda que ${deuda} (${moneda}).`
    : `${catalogo.DOM_0013.codigo} · Dejá el tipo de cambio vacío: la cuenta es de la misma moneda que ${deuda}.`;
}

/**
 * Lo que movió la cuenta por `importe` (`importeEnCuenta`) y el tipo de cambio
 * cargado, o lo que la persona tiene que corregir. `importe` y `monedaDeLaCuenta`
 * son `null` si ya fallaron antes: entonces no se calcula nada.
 */
export function movimientoEnCuenta({
  escrito,
  actor,
  dia,
  diaValido,
  importe,
  monedaDeLaCuenta,
  textos,
}: {
  readonly escrito: Escrito;
  readonly actor: Actor;
  readonly dia: string;
  readonly diaValido: boolean;
  readonly importe: Importe<Moneda> | null;
  readonly monedaDeLaCuenta: Moneda | null;
  readonly textos: TextosDeSaldo;
}): {
  readonly cambio: CambioCargado | null;
  readonly enCuenta: Importe<Moneda> | null;
  readonly errores: ErroresPorCampo;
} {
  const errores: Record<string, string> = {};
  // Sin fecha válida el tipo de cambio no se puede cargar (es "del día"): no se mira.
  const valorEscrito = (escrito.tipoDeCambio ?? "").trim();
  const valorLeido =
    valorEscrito === "" || !diaValido
      ? null
      : parsearValorTipoDeCambio(valorEscrito);
  if (valorLeido?.ok === false) {
    errores.tipoDeCambio = MENSAJE_CAMBIO_ILEGIBLE;
  }
  const cambio: CambioCargado | null =
    valorLeido?.ok === true
      ? {
          valor: valorLeido.valor,
          fuente: escrito.fuenteDelCambio ?? "",
          fecha: aFechaHora(dia),
          cargadoPor:
            actor.tipo === "persona" ? actor.usuarioId : actor.proceso,
        }
      : null;

  let enCuenta: Importe<Moneda> | null = null;
  if (
    importe !== null &&
    monedaDeLaCuenta !== null &&
    diaValido &&
    errores.tipoDeCambio === undefined
  ) {
    const convertido = importeEnCuenta(importe, monedaDeLaCuenta, cambio);
    if (convertido.ok) {
      enCuenta = convertido.valor;
    } else if (convertido.error.codigo === catalogo.DOM_0013.codigo) {
      errores.tipoDeCambio = mensajeDeCambio(
        convertido.error.motivo,
        importe.moneda,
        textos,
      );
    } else if (convertido.error.campo === "fuente") {
      errores.fuenteDelCambio = MENSAJE_FUENTE_DEL_CAMBIO;
    } else {
      errores.tipoDeCambio = "El tipo de cambio no es válido.";
    }
  }
  return { cambio, enCuenta, errores };
}

function dias(cantidad: number): string {
  return cantidad === 1 ? "1 día" : `${cantidad} días`;
}

/** Venció si el vencimiento es anterior a hoy: el mismo día todavía no. */
export function estaVencido(hoy: FechaHora, vencimiento: string): boolean {
  return diferenciaEnDias(hoy, aFechaHora(vencimiento)) > 0;
}

/** `10 días` desde el vencimiento, o vacío si todavía no venció. */
export function atrasoDe(hoy: FechaHora, vencimiento: string): string {
  return estaVencido(hoy, vencimiento)
    ? dias(diferenciaEnDias(hoy, aFechaHora(vencimiento)))
    : "";
}

/** Prisma toma `take` como entero de 32 bits: el máximo es "todas". */
export const TODAS = 2 ** 31 - 1;

export const MENSAJE_IMPORTE_ILEGIBLE =
  "Escribí el importe con coma para los decimales y, si querés, punto para los miles (por ejemplo 1.234,50).";

export const MENSAJE_CUENTA = "Elegí una cuenta activa.";

const esquemaId = z.uuid();

/** Los campos del formulario de un pago o un cobro, con el importe en la moneda de la deuda. */
export function camposDeMovimiento(
  moneda: Moneda,
): readonly (readonly [string, CampoAbm])[] {
  return [
    ["fecha", { tipo: "fecha", etiqueta: "Fecha" }],
    ["importe", { tipo: "texto", etiqueta: `Importe (${moneda})` }],
    [
      "cuentaId",
      {
        tipo: "relacion",
        etiqueta: "Cuenta",
        entidad: "Cuenta",
        mostrar: "nombre",
        obligatoria: true,
      },
    ],
    [
      "tipoDeCambio",
      {
        tipo: "texto",
        etiqueta: "Tipo de cambio (solo si la cuenta es de otra moneda)",
        opcional: true,
      },
    ],
    [
      "fuenteDelCambio",
      { tipo: "texto", etiqueta: "Fuente del tipo de cambio", opcional: true },
    ],
    ["observaciones", { tipo: "textoLargo", etiqueta: "Observaciones" }],
  ];
}

/** La cuenta con ese id si existe, no está dada de baja y está activa. */
export async function cuentaElegible(
  repos: RepositoriosEnTransaccion,
  id: string,
): Promise<RegistroAbm<"Cuenta"> | null> {
  const registro = esquemaId.safeParse(id).success
    ? await repos.abm("Cuenta").buscarPorId(id)
    : null;
  return registro === null ||
    registro.eliminadoEn !== undefined ||
    !registro.valor.activa
    ? null
    : registro;
}

/** Las cuentas activas, para elegir a cuál entra o de cuál sale. */
export async function cuentasActivas(
  repos: RepositoriosEnTransaccion,
): Promise<readonly OpcionDeRelacion[]> {
  const { registros } = await repos.abm("Cuenta").listar({
    buscaEn: [],
    filtros: [],
    marcadas: ["activa"],
    periodo: null,
    orden: "nombre",
    direccion: "asc",
    saltear: 0,
    cantidad: TODAS,
  });
  return registros.map(({ valor }) => ({
    valor: valor.id,
    texto: `${valor.nombre} · ${valor.moneda}`,
    tipoCuenta: valor.tipo,
  }));
}
