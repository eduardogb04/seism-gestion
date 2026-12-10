/**
 * Las líneas del desglose fiscal de un egreso dentro de un formulario (B1):
 * concepto, jurisdicción si la pide, importe y «Agregar línea», con el error de
 * la suma que no cierra debajo. Lo usan el alta común de egresos y el detalle
 * fiscal del egreso. El lector de comprobantes las completa por el evento de
 * filas (prefijo `linea`).
 */

import {
  CONCEPTOS_DE_DESGLOSE,
  conceptoConJurisdiccion,
  JURISDICCIONES,
} from "../../casos-uso/compartido/para-pantallas.ts";
import { CampoFilas, ErrorGeneral } from "../_ui/campo-filas.tsx";

export function FilasDeDesglose({
  titulo,
  inicial = [],
}: {
  readonly titulo: string;
  /** Las líneas ya cargadas (el detalle de un egreso); el alta arranca vacía. */
  readonly inicial?: readonly {
    readonly concepto: string;
    readonly jurisdiccion: string;
    readonly importe: string;
  }[];
}) {
  return (
    <>
      <CampoFilas
        key={JSON.stringify(inicial)}
        prefijo="linea"
        titulo={titulo}
        campoSelector="concepto"
        etiquetaSelector="Concepto"
        opciones={CONCEPTOS_DE_DESGLOSE}
        conJurisdiccion={CONCEPTOS_DE_DESGLOSE.map(({ valor }) => valor).filter(
          conceptoConJurisdiccion,
        )}
        jurisdicciones={JURISDICCIONES}
        conCertificado={false}
        agregar="Agregar línea"
        inicial={inicial.map((linea) => ({
          selector: linea.concepto,
          jurisdiccion: linea.jurisdiccion,
          importe: linea.importe,
        }))}
      />
      <ErrorGeneral campo="desglose" />
    </>
  );
}
