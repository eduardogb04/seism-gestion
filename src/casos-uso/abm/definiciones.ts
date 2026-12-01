/**
 * Las definiciones de todos los ABM, por entidad (F1-03, ADR 0031). Un ABM
 * nuevo suma su línea. Las acciones de los formularios reciben el **nombre**
 * de la entidad (una definición no viaja al navegador: lleva su validación) y
 * la buscan acá.
 */

import { z } from "zod";
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import type { EntidadAbm } from "../../puertos/repositorios/abm.ts";
import type { RepositoriosEnTransaccion } from "../../puertos/repositorios/transaccion.ts";
import { CAMIONES } from "./camiones.ts";
import { CENTROS_DE_COSTO } from "./centros-de-costo.ts";
import { CLIENTES } from "./clientes.ts";
import { CUENTAS } from "./cuentas.ts";
import { type ColumnaAbm, camposDe, type DefinicionAbm } from "./definicion.ts";
import { EGRESOS } from "./egresos.ts";
import { GASTOS_RECURRENTES } from "./gastos-recurrentes.ts";
import { GRUPOS } from "./grupos.ts";
import { PERSONAL } from "./personal.ts";
import { PLANTILLAS_DE_HITOS } from "./plantillas-de-hitos.ts";
import { PLANTILLAS_DE_RECURSOS } from "./plantillas-de-recursos.ts";
import { PROVEEDORES } from "./proveedores.ts";
import { SITIOS } from "./sitios.ts";
import { TIPOS_DE_SERVICIO } from "./tipos-de-servicio.ts";

export const DEFINICIONES: { readonly [E in EntidadAbm]: DefinicionAbm<E> } = {
  Grupo: GRUPOS,
  Cliente: CLIENTES,
  Proveedor: PROVEEDORES,
  Sitio: SITIOS,
  Camion: CAMIONES,
  TipoServicio: TIPOS_DE_SERVICIO,
  CentroCosto: CENTROS_DE_COSTO,
  Cuenta: CUENTAS,
  Egreso: EGRESOS,
  GastoRecurrente: GASTOS_RECURRENTES,
  Personal: PERSONAL,
  PlantillaHitos: PLANTILLAS_DE_HITOS,
  PlantillaRecursos: PLANTILLAS_DE_RECURSOS,
};

const esquemaEntidad = z
  .string()
  .refine((nombre): nombre is EntidadAbm =>
    Object.hasOwn(DEFINICIONES, nombre),
  );

function aplicar<E extends EntidadAbm, T>(
  entidad: E,
  trabajo: (definicion: DefinicionAbm<E>) => T,
): T {
  return trabajo(DEFINICIONES[entidad]);
}

/**
 * Corre `trabajo` con la definición de `entidad`. El nombre llega atado a una
 * acción de formulario, o sea de afuera: si no es el de un ABM, `DOM-0009`.
 */
export function conDefinicion<T>(
  entidad: unknown,
  trabajo: <E extends EntidadAbm>(definicion: DefinicionAbm<E>) => T,
): T {
  const leida = esquemaEntidad.safeParse(entidad);
  if (!leida.success) {
    throw nuevoError(catalogo.DOM_0009, { entidad });
  }
  return aplicar(leida.data, trabajo);
}

/** Una relación guarda el id: su columna es de texto, y su nombre sale de `campos`. */
function esColumna<E extends EntidadAbm>(
  definicion: DefinicionAbm<E>,
  nombre: string,
): nombre is ColumnaAbm<E> {
  return Object.hasOwn(definicion.campos, nombre);
}

/** Las columnas de `definicion` que son una relación con `destino`. */
function columnasHacia<E extends EntidadAbm>(
  definicion: DefinicionAbm<E>,
  destino: EntidadAbm,
): readonly ColumnaAbm<E>[] {
  return camposDe(definicion).flatMap(([nombre, campo]) =>
    campo.tipo === "relacion" &&
    campo.entidad === destino &&
    esColumna(definicion, nombre)
      ? [nombre]
      : [],
  );
}

/** ¿Hay algún registro vigente, de cualquier ABM o un servicio, que apunte al `id` de `destino`? */
export async function enUso(
  repos: RepositoriosEnTransaccion,
  destino: EntidadAbm,
  id: string,
): Promise<boolean> {
  for (const entidad of Object.keys(DEFINICIONES)) {
    const usado = await conDefinicion(entidad, async (definicion) => {
      for (const columna of columnasHacia(definicion, destino)) {
        if (await repos.abm(definicion.entidad).hayVigenteCon(columna, id)) {
          return true;
        }
      }
      return false;
    });
    if (usado) {
      return true;
    }
  }
  // Un servicio no es un ABM del molde, pero también usa clientes, tipos y sitios (F2-04).
  if (await repos.servicios.usa(destino, id)) {
    return true;
  }
  // Las situaciones sueltas de un cliente (F4-05); las de un servicio las cubre el servicio.
  return destino === "Cliente" && repos.sucesos.haySueltasDe(id);
}
