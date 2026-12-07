import { pantallaDeCodigo } from "../../casos-uso/sesion/errores.ts";
import type { ResultadoDeOperacion } from "../../server/operaciones/ejecutar.ts";
import type { EstadoFormulario } from "../_ui/formulario-abm.tsx";

export function estadoFiscal(
  escrito: EstadoFormulario["escrito"],
  resultado: Extract<ResultadoDeOperacion<unknown>, { ok: false }>,
): EstadoFormulario {
  const errores = resultado.errores ?? {};
  if (resultado.codigo !== "ENTRADA") {
    return { escrito, errores, error: pantallaDeCodigo(resultado.codigo) };
  }
  const mensaje =
    errores._ ??
    errores.id ??
    errores.mes ??
    errores.vencimientoId ??
    (Object.keys(errores).length === 0 ? resultado.mensaje : undefined);
  return {
    escrito,
    errores: mensaje === undefined ? errores : { ...errores, _: mensaje },
  };
}
