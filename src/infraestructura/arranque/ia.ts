/**
 * Punto de armado de la IA (A1): elige el adaptador según `IA` y arma la
 * puerta única `interpretar` con el registro de uso, el tope y los avisos.
 *
 * - `IA=doble` (o sin variable): el doble determinista; sin tabla de casos
 *   responde con error explícito, así que en la app solo sirve para ver que
 *   la lectura «no está disponible».
 * - `IA=openrouter`: el adaptador real, con `OPENROUTER_API_KEY` (el esquema
 *   del entorno ya la exigió).
 */
import { crearIaDoble } from "../../adaptadores/ia-doble/ia-doble.ts";
import { crearIaOpenRouter } from "../../adaptadores/ia-openrouter/ia-openrouter.ts";
import { crearLectorConfiguracion } from "../../adaptadores/prisma/configuracion.ts";
import type { PrismaClient } from "../../adaptadores/prisma/generado/client.ts";
import { crearRepositorioUsoIa } from "../../adaptadores/prisma/uso-ia.ts";
import { crearRepositorioUsuariosPrisma } from "../../adaptadores/prisma/usuarios.ts";
import {
  type GastoDelMes,
  gastoDelMes,
} from "../../casos-uso/ia/gasto-del-mes.ts";
import { crearInterpretar } from "../../casos-uso/ia/interpretar.ts";
import type { Reloj } from "../../dominio/compartido/reloj.ts";
import type { AdaptadorIa } from "../../puertos/ia.ts";
import type { Entorno } from "../entorno.ts";
import { log } from "../log.ts";
import { armarAvisos } from "./avisos.ts";

export type ArmadoIa = {
  readonly interpretar: ReturnType<typeof crearInterpretar>;
  /** `true` si hay un proveedor real: sin él, la lectura de documentos no se ofrece. */
  readonly disponible: boolean;
  /** El gasto del mes contra el tope (Configuración → IA). */
  readonly gastoDelMes: () => Promise<GastoDelMes>;
};

export function armarIa(
  entorno: Entorno,
  prisma: PrismaClient,
  reloj: Reloj,
): ArmadoIa {
  const configuracion = crearLectorConfiguracion(prisma);
  const real =
    entorno.IA === "openrouter" && entorno.OPENROUTER_API_KEY !== undefined;
  const adaptador: AdaptadorIa =
    real && entorno.OPENROUTER_API_KEY !== undefined
      ? crearIaOpenRouter({ llave: entorno.OPENROUTER_API_KEY, configuracion })
      : crearIaDoble([]);
  const { avisosIa } = armarAvisos({
    usuarios: crearRepositorioUsuariosPrisma(prisma),
    log,
  });
  return {
    interpretar: crearInterpretar({
      adaptador,
      usos: crearRepositorioUsoIa(prisma),
      configuracion,
      reloj,
      avisos: avisosIa,
    }),
    disponible: real,
    gastoDelMes: () =>
      gastoDelMes(reloj, {
        usos: crearRepositorioUsoIa(prisma),
        configuracion,
      }),
  };
}
