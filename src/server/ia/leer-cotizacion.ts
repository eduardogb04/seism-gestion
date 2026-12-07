/**
 * Leer una cotización desde foto o PDF (H1). La acción de la app le pasa la
 * sesión y las imágenes que armó el navegador; acá se valida todo de nuevo, se
 * llama a `interpretar` (tope, registro de uso, Zod), se cruza sin IA contra
 * las reglas de plata y se devuelve **solo lo que la pantalla va a mostrar**: los
 * campos de la cotización y los hitos propuestos. Nada se guarda: la persona
 * revisa, edita lo que quiera y guarda con el botón de siempre.
 */
import {
  ESQUEMA_JSON_COTIZACION,
  esquemaLecturaCotizacion,
  hitosLeidos,
  INSTRUCCIONES_COTIZACION,
  PEDIDO_COTIZACION,
  PERFIL_COTIZACION,
  totalLeido,
  VERSION_PROMPT_COTIZACION,
} from "../../casos-uso/ia/lectura-cotizacion.ts";
import { ROLES_QUE_ESCRIBEN_SERVICIOS } from "../../casos-uso/servicios/servicios.ts";
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import { formatearUsd } from "../../dominio/compartido/micro-usd.ts";
import {
  cruzarHitosLeidos,
  textoDePorcentaje,
} from "../../dominio/servicios/hitos-cobrables.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import {
  adjuntosDe,
  type ImagenRecibida,
  paraFormulario,
  previos,
  type Rechazo,
  rechazoDe,
} from "./leer-comprobante.ts";

/** Una cotización larga puede tener el detalle de pagos en la tercera o cuarta página. */
export const PAGINAS_DE_COTIZACION = 5;

/** Un hito propuesto como lo muestra la lista editable. */
export type HitoPropuestoEnPantalla = {
  readonly texto: string;
  readonly cobro: "" | "importe" | "porcentaje";
  readonly importe: string;
  readonly moneda: string;
  readonly porcentaje: string;
};

export type LecturaDeCotizacion = {
  readonly ok: true;
  /** Lo que se escribe en el formulario, por nombre de campo. */
  readonly campos: Readonly<Record<string, string>>;
  readonly hitos: readonly HitoPropuestoEnPantalla[];
  readonly avisos: readonly string[];
  /** Campos del formulario que hay que mirar con cuidado. */
  readonly dudosos: readonly string[];
  readonly costoUsd: string;
};

export async function leerCotizacionDeServicio(entrada: {
  readonly sesion: { readonly usuarioId: string; readonly rol: string };
  readonly imagenes: readonly ImagenRecibida[];
}): Promise<LecturaDeCotizacion | Rechazo> {
  const { sesion } = entrada;
  if (!ROLES_QUE_ESCRIBEN_SERVICIOS.some((rol) => rol === sesion.rol)) {
    return rechazoDe(nuevoError(catalogo.AUT_0003, { motivo: "lectura" }));
  }
  const adjuntos = adjuntosDe(entrada.imagenes, PAGINAS_DE_COTIZACION);
  if (typeof adjuntos === "string") {
    return { ok: false, mensaje: adjuntos };
  }
  try {
    const impedido = await previos(sesion);
    if (impedido !== null) {
      return impedido;
    }
    const lectura = await armado().ia.interpretar({
      perfil: PERFIL_COTIZACION,
      entrada: PEDIDO_COTIZACION,
      instrucciones: INSTRUCCIONES_COTIZACION,
      adjuntos,
      versionPrompt: VERSION_PROMPT_COTIZACION,
      esquemaJson: ESQUEMA_JSON_COTIZACION,
      esquemaSalida: esquemaLecturaCotizacion,
      pedidoPor: sesion.usuarioId,
    });
    const leida = lectura.propuesta;
    const total = totalLeido(leida);
    const cruce = cruzarHitosLeidos(hitosLeidos(leida), total, leida.moneda);
    const avisos = [...cruce.avisos];
    const campos: Record<string, string> = {};
    const dudosos: string[] = [];
    if (leida.fecha !== null) {
      campos.fecha = leida.fecha;
    }
    if (leida.moneda !== null) {
      campos.importeMoneda = leida.moneda;
    }
    if (total !== null) {
      campos.importe = paraFormulario(total);
    } else {
      dudosos.push("importe");
      avisos.push("No se pudo leer el total sin IVA: escribilo a mano.");
    }
    if (leida.moneda === null) {
      dudosos.push("importe");
    }
    if (leida.vigenciaDias !== null) {
      campos.vigenciaDias = String(leida.vigenciaDias);
    }
    return {
      ok: true,
      campos,
      hitos: cruce.hitos.map(({ texto, cobro }) => ({
        texto,
        cobro: cobro?.tipo ?? "",
        importe:
          cobro?.tipo === "importe" ? paraFormulario(cobro.centavos) : "",
        moneda: cobro?.tipo === "importe" ? cobro.moneda : "",
        porcentaje:
          cobro?.tipo === "porcentaje"
            ? textoDePorcentaje(cobro.centesimas)
            : "",
      })),
      avisos,
      dudosos,
      costoUsd: formatearUsd(lectura.costoUsd),
    };
  } catch (error) {
    return rechazoDe(error);
  }
}
