/**
 * `conversar` (A2): la puerta del asistente al modelo con herramientas. Hace
 * lo mismo que `interpretar` en cuanto a plata: controla el tope mensual
 * **antes** de llamar (`IA-0001`, con aviso a los administradores) y deja la
 * fila de `uso_ia` (perfil, modelo, costo real, quién lo pidió y lo que
 * contestó el modelo) **antes** de devolver. No valida contra un esquema:
 * lo que el modelo pide hacer lo valida el asistente herramienta por
 * herramienta.
 */
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import { formatearUsd } from "../../dominio/compartido/micro-usd.ts";
import type { Reloj } from "../../dominio/compartido/reloj.ts";
import type {
  AdaptadorConversacionIa,
  PreguntaConversacion,
  RespuestaConversacion,
} from "../../puertos/asistente.ts";
import type { AvisosIa } from "../../puertos/ia.ts";
import type { LectorConfiguracion } from "../../puertos/repositorios/configuracion.ts";
import type { RepositorioUsoIa } from "../../puertos/repositorios/uso-ia.ts";
import { leerCostoEstimado, leerTope, mesDe } from "./tope.ts";

export type DependenciasConversar = {
  readonly adaptador: AdaptadorConversacionIa;
  readonly usos: RepositorioUsoIa;
  readonly configuracion: LectorConfiguracion;
  readonly reloj: Reloj;
  readonly avisos: AvisosIa;
};

export type Conversar = (
  pregunta: PreguntaConversacion,
  pedidoPor: string,
) => Promise<RespuestaConversacion>;

export function crearConversar({
  adaptador,
  usos,
  configuracion,
  reloj,
  avisos,
}: DependenciasConversar): Conversar {
  return async function conversar(pregunta, pedidoPor) {
    const ahora = reloj.ahora();
    const mes = mesDe(ahora);
    const tope = await leerTope(configuracion);
    const estimado = await leerCostoEstimado(configuracion, pregunta.perfil);
    const acumulado = await usos.costoEntre(mes.desde, mes.hasta);
    if (acumulado + estimado > tope) {
      const error = nuevoError(catalogo.IA_0001, {
        acumulado: formatearUsd(acumulado),
        estimado: formatearUsd(estimado),
        tope: formatearUsd(tope),
        mes: mes.etiqueta,
        perfil: pregunta.perfil,
      });
      await avisos.topeSuperado(error);
      throw error;
    }
    const respuesta = await adaptador.conversar(pregunta);
    try {
      await usos.registrar({
        en: ahora,
        perfil: pregunta.perfil,
        modelo: respuesta.modelo,
        versionPrompt: respuesta.versionPrompt,
        costoMicroUsd: respuesta.costoMicroUsd,
        tokens: respuesta.tokens,
        propuesta: {
          contenido: respuesta.contenido,
          llamadas: respuesta.llamadas.map(({ nombre, argumentos }) => ({
            nombre,
            argumentos,
          })),
        },
        propuestaValida: true,
        pedidoPor,
      });
    } catch (causa) {
      throw nuevoError(
        catalogo.INF_0001,
        {
          motivo: "no se pudo registrar el uso de IA",
          perfil: pregunta.perfil,
        },
        causa,
      );
    }
    return respuesta;
  };
}
