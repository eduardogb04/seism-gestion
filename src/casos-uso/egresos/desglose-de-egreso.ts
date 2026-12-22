/**
 * Escribir el desglose fiscal de un egreso (B1): lo comparten el detalle del
 * egreso y el alta (factura A al 21 %). Aparte de `detalle-fiscal.ts` para que
 * la definición del ABM de egresos no dependa de ella.
 */

import type { Actor } from "../../dominio/compartido/actor.ts";
import {
  crearAuditable,
  marcarEliminado,
} from "../../dominio/compartido/auditable.ts";
import { esJurisdiccion } from "../../dominio/compartido/fiscal.ts";
import { identificadorDesde } from "../../dominio/compartido/identificador.ts";
import {
  type Moneda,
  parsearImporte,
} from "../../dominio/compartido/importe.ts";
import type { Reloj } from "../../dominio/compartido/reloj.ts";
import {
  atajoFacturaA,
  atajoSinCredito,
  conceptoConJurisdiccion,
  esConceptoDeDesglose,
  type FilaDeDesglose,
} from "../../dominio/egresos/desglose.ts";
import type { GeneradorId } from "../../puertos/generador-id.ts";
import type { RegistroAbm } from "../../puertos/repositorios/abm.ts";
import type { RepositoriosEnTransaccion } from "../../puertos/repositorios/transaccion.ts";
import type { Escrito } from "../abm/definicion.ts";
import {
  filasEscritas,
  MAXIMO_DE_FILAS,
  nombreDeFila,
} from "../compartido/filas-escritas.ts";

export type AtajoFiscal = "factura_a_21" | "factura_a_105" | "sin_credito";

export function esAtajoFiscal(texto: string): texto is AtajoFiscal {
  return (
    texto === "factura_a_21" ||
    texto === "factura_a_105" ||
    texto === "sin_credito"
  );
}

/**
 * Reemplaza el desglose del egreso por `filas`: da de baja las líneas vigentes y
 * crea las nuevas. Lo usan el detalle y el alta del egreso (factura A).
 */
export async function reemplazarDesglose(
  repos: RepositoriosEnTransaccion,
  actor: Actor,
  reloj: Reloj,
  generadorId: GeneradorId,
  egresoId: string,
  filas: readonly FilaDeDesglose[],
): Promise<void> {
  for (const linea of await repos.desgloseDeEgresos.listarDe([egresoId])) {
    const baja = marcarEliminado(linea, actor, reloj);
    if (baja.ok) {
      await repos.desgloseDeEgresos.actualizar(actor, baja.valor, "eliminar");
    }
  }
  for (const fila of filas) {
    await repos.desgloseDeEgresos.crear(
      actor,
      crearAuditable(
        {
          id: identificadorDesde<string>(generadorId.generar()),
          egresoId,
          concepto: fila.concepto,
          jurisdiccion: fila.jurisdiccion,
          importeCentavos: fila.centavos,
        },
        actor,
        reloj,
      ),
    );
  }
}

/** El atajo del 21 % que el alta aplica a una factura A. */
export function filasDelAtajo(
  atajo: AtajoFiscal,
  total: RegistroAbm<"Egreso">["valor"]["importe"],
): readonly FilaDeDesglose[] {
  switch (atajo) {
    case "factura_a_21":
      return atajoFacturaA(total, "21");
    case "factura_a_105":
      return atajoFacturaA(total, "10,5");
    case "sin_credito":
      return atajoSinCredito(total);
  }
}

/** El prefijo de los controles de cada línea del desglose (`linea.0.concepto`). */
export const PREFIJO_DE_LINEA = "linea";

/** Se muestra en `desglose`, debajo de las líneas. */
export const MENSAJE_DEMASIADAS_LINEAS = `El desglose admite hasta ${MAXIMO_DE_FILAS} líneas: quitá las que sobran. No se guardó nada.`;

const MENSAJE_IMPORTE =
  "Escribí el importe con coma para los decimales (por ejemplo 2.100,00).";

/**
 * Las líneas del desglose escritas en un formulario (`linea.<n>.<campo>`), en
 * la moneda del egreso, y lo que hay que corregir en cada una, por campo. Lo
 * usan el detalle fiscal y el alta del egreso. No mira si el desglose cierra:
 * eso es `erroresDeDesglose`.
 */
export function lineasEscritas(
  escrito: Escrito,
  moneda: Moneda,
): {
  readonly filas: readonly FilaDeDesglose[];
  readonly errores: Readonly<Record<string, string>>;
} {
  const filas: FilaDeDesglose[] = [];
  const errores: Record<string, string> = {};
  const leidas = filasEscritas(escrito, PREFIJO_DE_LINEA);
  if (leidas.sobran) {
    errores.desglose = MENSAJE_DEMASIADAS_LINEAS;
  }
  for (const { indice, campos } of leidas.filas) {
    const concepto = (campos.concepto ?? "").trim();
    const jurisdiccion = (campos.jurisdiccion ?? "").trim();
    const importe = parsearImporte(campos.importe ?? "", moneda);
    if (!esConceptoDeDesglose(concepto)) {
      errores[nombreDeFila(PREFIJO_DE_LINEA, indice, "concepto")] =
        "Elegí el concepto.";
      continue;
    }
    const lleva = conceptoConJurisdiccion(concepto);
    if (lleva && !esJurisdiccion(jurisdiccion)) {
      errores[nombreDeFila(PREFIJO_DE_LINEA, indice, "jurisdiccion")] =
        "Elegí la jurisdicción.";
    }
    if (!importe.ok) {
      errores[nombreDeFila(PREFIJO_DE_LINEA, indice, "importe")] =
        MENSAJE_IMPORTE;
      continue;
    }
    filas.push({
      concepto,
      jurisdiccion: lleva && jurisdiccion !== "" ? jurisdiccion : null,
      centavos: importe.valor.centavos,
    });
  }
  return { filas, errores };
}
