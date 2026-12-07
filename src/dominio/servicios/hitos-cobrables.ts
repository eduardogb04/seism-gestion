/**
 * Los hitos que se cobran (H1): un hito lleva un importe fijo **o** un
 * porcentaje, nunca los dos. Acá están las reglas puras: validar lo escrito, el
 * monto de un hito contra la base (la OC vigente o, si todavía no hay, la
 * cotización), el aviso de la suma en «por hitos», el texto de una plantilla
 * («Firma · 30 %») y el cruce sin IA de lo que leyó el modelo de una
 * cotización. Todo en centavos (`bigint`) y en centésimas de porcentaje (entero).
 */

import {
  crearImporte,
  formatearImporte,
  type Importe,
  MONEDAS,
  type Moneda,
  parsearImporte,
} from "../compartido/importe.ts";

/** Lo que se cobra de un hito. */
export type CobroDeHito =
  | {
      readonly tipo: "importe";
      readonly centavos: bigint;
      readonly moneda: Moneda;
    }
  | {
      readonly tipo: "porcentaje";
      /** En centésimas: 30 % es `3000`. */
      readonly centesimas: number;
    };

export type EscritoDeCobro = {
  /** `importe`, `porcentaje` o vacío (no se cobra). */
  readonly cobro: string | null;
  readonly importe: string | null;
  readonly moneda: string | null;
  readonly porcentaje: string | null;
};

/** `"30"`, `"12,5"`, `"12.50"` → `1250`; `null` si no es un porcentaje entre 0,01 y 100 con hasta dos decimales. */
export function centesimasDePorcentaje(texto: string): number | null {
  const partes = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(texto.trim());
  if (partes === null) {
    return null;
  }
  const valor =
    Number(partes[1]) * 100 + Number((partes[2] ?? "").padEnd(2, "0"));
  return valor > 0 && valor <= 10000 ? valor : null;
}

/** `3000` → `"30"`; `1250` → `"12,5"`; `1205` → `"12,05"`. */
export function textoDePorcentaje(centesimas: number): string {
  const enteros = Math.trunc(centesimas / 100);
  const resto = centesimas % 100;
  return resto === 0
    ? String(enteros)
    : `${enteros},${String(resto).padStart(2, "0").replace(/0$/, "")}`;
}

/** Lo escrito en el formulario de un hito a lo que se guarda; el mensaje si hay algo para corregir. */
export function leerCobro(
  escrito: EscritoDeCobro,
):
  | { readonly ok: true; readonly cobro: CobroDeHito | null }
  | { readonly ok: false; readonly errores: Record<string, string> } {
  const cobro = (escrito.cobro ?? "").trim();
  if (cobro === "") {
    return { ok: true, cobro: null };
  }
  if (cobro === "porcentaje") {
    const centesimas = centesimasDePorcentaje(escrito.porcentaje ?? "");
    return centesimas === null
      ? {
          ok: false,
          errores: {
            cobroPorcentaje:
              "Escribí un porcentaje entre 0,01 y 100 (hasta dos decimales).",
          },
        }
      : { ok: true, cobro: { tipo: "porcentaje", centesimas } };
  }
  if (cobro === "importe") {
    const moneda = MONEDAS.find((codigo) => codigo === escrito.moneda);
    if (moneda === undefined) {
      return { ok: false, errores: { cobroMoneda: "Elegí la moneda." } };
    }
    const leido = parsearImporte(escrito.importe ?? "", moneda);
    return leido.ok && leido.valor.centavos > 0n
      ? {
          ok: true,
          cobro: {
            tipo: "importe",
            centavos: leido.valor.centavos,
            moneda,
          },
        }
      : {
          ok: false,
          errores: {
            cobroImporte:
              "Escribí un importe mayor que cero, con coma para los decimales (por ejemplo 1.234,50).",
          },
        };
  }
  return {
    ok: false,
    errores: { cobro: "Elegí si se cobra por importe o por porcentaje." },
  };
}

/** La base contra la que se miden los porcentajes: la OC vigente (con sus ampliaciones) o la cotización. */
export type BaseDeHitos = {
  readonly importe: Importe<Moneda>;
  readonly de: "orden" | "cotizacion";
};

/** Cuánto es un hito en plata: su importe, o su porcentaje de la base; `null` si no se cobra o no hay base. */
export function montoDeHito(
  cobro: CobroDeHito | null,
  base: BaseDeHitos | null,
): Importe<Moneda> | null {
  if (cobro === null) {
    return null;
  }
  if (cobro.tipo === "importe") {
    return crearImporte(cobro.centavos, cobro.moneda);
  }
  if (base === null) {
    return null;
  }
  const centavos =
    (base.importe.centavos * BigInt(cobro.centesimas) + 5000n) / 10000n;
  return crearImporte(centavos, base.importe.moneda);
}

/** Hasta dónde una diferencia es redondeo: un peso o el 0,1 % de la base. */
function tolerancia(base: bigint): bigint {
  return base / 1000n > 100n ? base / 1000n : 100n;
}

/**
 * El aviso suave de la sección de hitos en «por hitos»: la suma de lo que se
 * cobra no cierra con la base. `null` si cierra, si no hay nada que medir o si
 * no hay base. No bloquea nada.
 */
export function avisoDeSumaDeHitos(
  cobros: readonly (CobroDeHito | null)[],
  base: BaseDeHitos | null,
): string | null {
  const cobrables = cobros.filter((cobro) => cobro !== null);
  if (cobrables.length === 0 || base === null) {
    return null;
  }
  const origen = base.de === "orden" ? "la orden de compra" : "la cotización";
  const enOtraMoneda = cobrables.some(
    (cobro) => cobro.tipo === "importe" && cobro.moneda !== base.importe.moneda,
  );
  if (enOtraMoneda) {
    return `Hay hitos que se cobran en otra moneda que ${origen} (${base.importe.moneda}): no se pueden sumar.`;
  }
  const suma = cobrables.reduce(
    (total, cobro) => total + (montoDeHito(cobro, base)?.centavos ?? 0n),
    0n,
  );
  const diferencia = suma - base.importe.centavos;
  if (
    (diferencia < 0n ? -diferencia : diferencia) <=
    tolerancia(base.importe.centavos)
  ) {
    return null;
  }
  const suma_ = crearImporte(suma, base.importe.moneda);
  return `Los hitos que se cobran suman ${formatearImporte(suma_)} y ${origen} es de ${formatearImporte(base.importe)} (${diferencia > 0n ? "se pasan" : "faltan"} ${formatearImporte(crearImporte(diferencia < 0n ? -diferencia : diferencia, base.importe.moneda))}).`;
}

// ---------------------------------------------------------------- plantillas

const CON_PORCENTAJE =
  /^(.*?)\s*(?:[·\-–—]|\()\s*(\d{1,3}(?:[.,]\d{1,2})?)\s*%\s*\)?$/;

/** El texto de un ítem de plantilla («Firma · 30 %») en el hito y su porcentaje; sin «%» al final, solo el texto. */
export function partirHitoDePlantilla(texto: string): {
  readonly texto: string;
  readonly centesimas: number | null;
} {
  const partes = CON_PORCENTAJE.exec(texto.trim());
  const centesimas =
    partes?.[2] === undefined ? null : centesimasDePorcentaje(partes[2]);
  if (partes === null || centesimas === null || partes[1] === "") {
    return { texto: texto.trim(), centesimas: null };
  }
  return { texto: partes[1] ?? "", centesimas };
}

/** Lo contrario: el ítem como se escribe en la lista de la plantilla. */
export function unirHitoDePlantilla(
  texto: string,
  centesimas: number | null,
): string {
  return centesimas === null
    ? texto
    : `${texto} · ${textoDePorcentaje(centesimas)} %`;
}

/** Los porcentajes de una plantilla no pueden pasar del 100 %: el mensaje si se pasan. */
export function errorDeSumaDePlantilla(
  textos: readonly string[],
): string | null {
  const suma = textos.reduce(
    (total, texto) => total + (partirHitoDePlantilla(texto).centesimas ?? 0),
    0,
  );
  return suma > 10000
    ? `Los porcentajes de la plantilla suman ${textoDePorcentaje(suma)} %: no pueden pasar de 100 %.`
    : null;
}

// ---------------------------------------------------------------- lectura con IA

/** Un hito propuesto por la lectura de una cotización. */
export type HitoLeido = {
  readonly texto: string;
  readonly seCobra: boolean;
  readonly importeCentavos: bigint | null;
  readonly centesimas: number | null;
};

export type HitoPropuesto = {
  readonly texto: string;
  readonly cobro: CobroDeHito | null;
};

/**
 * Lo que sale de cruzar la lectura sin IA: los hitos con importe y porcentaje
 * a la vez se quedan con el importe; si los importes (o los %) no cierran con
 * el total (tolerancia del 2 %, como en A1), se avisa. Los % que suman 100 se
 * toman como del total.
 */
export function cruzarHitosLeidos(
  hitos: readonly HitoLeido[],
  totalCentavos: bigint | null,
  moneda: Moneda | null,
): {
  readonly hitos: readonly HitoPropuesto[];
  readonly avisos: readonly string[];
} {
  const avisos: string[] = [];
  const propuestos: HitoPropuesto[] = hitos.map((hito) => {
    let cobro: CobroDeHito | null = null;
    if (hito.seCobra) {
      if (
        hito.importeCentavos !== null &&
        hito.importeCentavos > 0n &&
        moneda !== null
      ) {
        cobro = { tipo: "importe", centavos: hito.importeCentavos, moneda };
      } else if (
        hito.centesimas !== null &&
        hito.centesimas > 0 &&
        hito.centesimas <= 10000
      ) {
        cobro = { tipo: "porcentaje", centesimas: hito.centesimas };
      }
    }
    return { texto: hito.texto, cobro };
  });
  const sinDato = hitos.filter(
    (hito, lugar) => hito.seCobra && propuestos[lugar]?.cobro === null,
  );
  if (sinDato.length > 0) {
    avisos.push(
      `${sinDato.length === 1 ? "Un hito se cobra" : `${sinDato.length} hitos se cobran`} pero no se leyó su importe ni su porcentaje: completalo a mano.`,
    );
  }
  const importes = propuestos.flatMap(({ cobro }) =>
    cobro?.tipo === "importe" ? [cobro.centavos] : [],
  );
  const porcentajes = propuestos.flatMap(({ cobro }) =>
    cobro?.tipo === "porcentaje" ? [cobro.centesimas] : [],
  );
  if (totalCentavos !== null && moneda !== null) {
    const sumaDeImportes = importes.reduce((a, b) => a + b, 0n);
    const sumaDePorcentajes = porcentajes.reduce((a, b) => a + b, 0);
    const equivalente =
      sumaDeImportes +
      (totalCentavos * BigInt(sumaDePorcentajes) + 5000n) / 10000n;
    const margen = totalCentavos / 50n > 100n ? totalCentavos / 50n : 100n;
    const falta = equivalente - totalCentavos;
    if (
      (importes.length > 0 || porcentajes.length > 0) &&
      (falta < 0n ? -falta : falta) > margen
    ) {
      avisos.push(
        `Los hitos que se cobran suman ${formatearImporte(crearImporte(equivalente, moneda))} y el total leído es ${formatearImporte(crearImporte(totalCentavos, moneda))}: revisá los importes.`,
      );
    }
  } else if (porcentajes.length > 0) {
    const suma = porcentajes.reduce((a, b) => a + b, 0);
    if (suma !== 10000) {
      avisos.push(
        `Los porcentajes de los hitos suman ${textoDePorcentaje(suma)} %, no 100 %: revisalos.`,
      );
    }
  }
  return { hitos: propuestos, avisos };
}
