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
import { identificadorDesde } from "../../dominio/compartido/identificador.ts";
import type { Reloj } from "../../dominio/compartido/reloj.ts";
import {
  atajoFacturaA,
  atajoSinCredito,
  type FilaDeDesglose,
} from "../../dominio/egresos/desglose.ts";
import type { GeneradorId } from "../../puertos/generador-id.ts";
import type { RegistroAbm } from "../../puertos/repositorios/abm.ts";
import type { RepositoriosEnTransaccion } from "../../puertos/repositorios/transaccion.ts";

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
