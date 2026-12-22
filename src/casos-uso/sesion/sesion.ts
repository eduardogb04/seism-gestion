/**
 * El flujo de sesión (F0-31, ADR 0027). Después de que el proveedor de
 * identidad verificó quién es (`Identidad.completarLogin`), acá se decide si
 * entra:
 *
 * - `completarSesion(identidad, agente)`: si el email (en minúsculas) no es un
 *   usuario **activo**, o el proveedor no lo verificó, rebota con `AUT-0001`
 *   **sin crear nada**. Si lo es, abre una sesión de 12 horas en `sesiones`
 *   (el token de 256 bits lo genera el repositorio, F0-30). La cookie la pone
 *   la app.
 * - `validarSesion(id)`: cada request valida la sesión **contra la base**
 *   —que exista, que no haya vencido (12 h, o 2 h sin uso) y que su usuario siga activo—, con una
 *   caché en memoria de **30 s como máximo**, medidos con el reloj inyectado.
 *   Por eso revocar a alguien (que además borra sus sesiones) le corta la
 *   sesión activa a más tardar 30 s después. Si no valida, `AUT-0002`.
 * - `cerrarSesion(id)`: la quita de la base y de la caché.
 * - `invalidarUsuario(usuarioId)` (F0-32, ADR 0028): saca de la caché todas
 *   las entradas de ese usuario. Lo llaman los casos de uso de usuarios al
 *   revocar o cambiar el rol, así el corte se ve en la **siguiente** request y
 *   no a los 30 s.
 *
 * La caché es de este objeto: el punto de armado crea uno por proceso. Con
 * más de un proceso web, `invalidarUsuario` solo alcanza al suyo: ahí la
 * invalidación tendría que pasar por la base (ADR 0028).
 */

import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import {
  type ErrorSistema,
  nuevoError,
} from "../../dominio/compartido/errores/error-sistema.ts";
import type { Identificador } from "../../dominio/compartido/identificador.ts";
import {
  esAnterior,
  type FechaHora,
  type Reloj,
} from "../../dominio/compartido/reloj.ts";
import type { IdentidadVerificada } from "../../puertos/identidad.ts";
import type { Sesion } from "../../puertos/repositorios/sesiones.ts";
import type { Transaccional } from "../../puertos/repositorios/transaccion.ts";
import type { Rol, Usuario } from "../../puertos/repositorios/usuarios.ts";
import { milisegundosEntre, sumarSegundos } from "./tiempo.ts";

/** Cuánto dura una sesión desde que se abre (ADR 0027). */
export const DURACION_SESION_SEGUNDOS = 12 * 60 * 60;

/** Una sesión sin uso por más de esto vence, aunque no hayan pasado las 12 horas (R14). */
export const INACTIVIDAD_SESION_SEGUNDOS = 2 * 60 * 60;

/** Cada cuánto, como mucho, se anota en la base que la sesión se usó (no se escribe en cada pedido). */
export const ACTUALIZAR_USO_CADA_SEGUNDOS = 5 * 60;

/** `true` si pasaron 2 horas o más desde el último uso. */
export function venceSinUso(ultimoUso: FechaHora, ahora: FechaHora): boolean {
  return (
    milisegundosEntre(ultimoUso, ahora) >= INACTIVIDAD_SESION_SEGUNDOS * 1000
  );
}

/** `true` si el último uso anotado es lo bastante viejo como para volver a anotarlo. */
export function hayQueAnotarElUso(
  ultimoUso: FechaHora,
  ahora: FechaHora,
): boolean {
  return (
    milisegundosEntre(ultimoUso, ahora) >= ACTUALIZAR_USO_CADA_SEGUNDOS * 1000
  );
}

/** Lo más que una validación puede venir de la caché sin volver a la base. */
export const CACHE_SESION_MS = 30_000;

/** Una sesión que validó, con quién es. Es lo que la app llama "la sesión actual". */
export type SesionValida = {
  readonly sesionId: string;
  readonly expiraEn: FechaHora;
  readonly usuario: {
    readonly id: Identificador<"Usuario">;
    readonly email: string;
    readonly nombre: string | null;
    readonly rol: Rol;
  };
};

export type DependenciasSesion = {
  readonly transaccional: Transaccional;
  readonly reloj: Reloj;
};

export type CasosUsoSesion = {
  /** Abre la sesión de un usuario activo, o `AUT-0001` sin crear nada. */
  completarSesion(
    identidad: IdentidadVerificada,
    agente: string | null,
  ): Promise<Sesion>;
  /** La sesión y su usuario, contra la base (caché ≤ 30 s), o `AUT-0002`. */
  validarSesion(id: string): Promise<SesionValida>;
  cerrarSesion(id: string): Promise<void>;
  /** Olvida lo que la caché sabe de las sesiones de ese usuario (solo este proceso). */
  invalidarUsuario(usuarioId: Identificador<"Usuario">): void;
};

function estaActivo(usuario: Usuario | null): usuario is Usuario {
  return (
    usuario !== null &&
    usuario.valor.estado === "activo" &&
    usuario.eliminadoEn === undefined
  );
}

function sesionInvalida(motivo: string): ErrorSistema {
  return nuevoError(catalogo.AUT_0002, { motivo });
}

export function crearCasosUsoSesion({
  transaccional,
  reloj,
}: DependenciasSesion): CasosUsoSesion {
  const cache = new Map<
    string,
    { readonly valida: SesionValida; readonly consultadaEn: FechaHora }
  >();

  function vigente(consultadaEn: FechaHora, ahora: FechaHora): boolean {
    const transcurrido = milisegundosEntre(consultadaEn, ahora);
    return transcurrido >= 0 && transcurrido < CACHE_SESION_MS;
  }

  /** Saca de la caché lo que ya no se puede usar, para que no crezca sin tope. */
  function podar(ahora: FechaHora): void {
    for (const [id, entrada] of cache) {
      if (!vigente(entrada.consultadaEn, ahora)) {
        cache.delete(id);
      }
    }
  }

  function consultar(id: string, ahora: FechaHora): Promise<SesionValida> {
    return transaccional.ejecutar(async (repos) => {
      const sesion = await repos.sesiones.buscarPorId(id);
      if (sesion === null) {
        throw sesionInvalida("la sesión no existe");
      }
      if (!esAnterior(ahora, sesion.expiraEn)) {
        throw sesionInvalida("la sesión venció");
      }
      if (venceSinUso(sesion.ultimoUso, ahora)) {
        throw sesionInvalida("la sesión venció por inactividad");
      }
      const usuario = await repos.usuarios.buscarPorId(sesion.usuarioId);
      if (!estaActivo(usuario)) {
        throw sesionInvalida("el usuario de la sesión ya no está activo");
      }
      if (hayQueAnotarElUso(sesion.ultimoUso, ahora)) {
        await repos.sesiones.registrarUso(id, ahora);
      }
      return {
        sesionId: sesion.id,
        expiraEn: sesion.expiraEn,
        usuario: {
          id: usuario.valor.id,
          email: usuario.valor.email,
          nombre: usuario.valor.nombre,
          rol: usuario.valor.rol,
        },
      };
    });
  }

  return {
    async completarSesion(identidad, agente) {
      if (identidad.emailVerificado !== true) {
        throw nuevoError(catalogo.AUT_0001, {
          motivo: "el proveedor no verificó el email",
          proveedor: identidad.proveedor,
        });
      }
      const email = identidad.email.trim().toLowerCase();
      const ahora = reloj.ahora();
      return transaccional.ejecutar(async (repos) => {
        const usuario = await repos.usuarios.buscarPorEmail(email);
        if (!estaActivo(usuario)) {
          throw nuevoError(catalogo.AUT_0001, {
            motivo:
              usuario === null
                ? "el email no es un usuario"
                : "el usuario no está activo",
            proveedor: identidad.proveedor,
          });
        }
        return repos.sesiones.abrir({
          usuarioId: usuario.valor.id,
          creadaEn: ahora,
          expiraEn: sumarSegundos(ahora, DURACION_SESION_SEGUNDOS),
          agente,
        });
      });
    },

    async validarSesion(id) {
      const ahora = reloj.ahora();
      const enCache = cache.get(id);
      if (enCache !== undefined && vigente(enCache.consultadaEn, ahora)) {
        if (!esAnterior(ahora, enCache.valida.expiraEn)) {
          cache.delete(id);
          throw sesionInvalida("la sesión venció");
        }
        return enCache.valida;
      }
      cache.delete(id);
      const valida = await consultar(id, ahora);
      podar(ahora);
      cache.set(id, { valida, consultadaEn: ahora });
      return valida;
    },

    async cerrarSesion(id) {
      cache.delete(id);
      await transaccional.ejecutar((repos) => repos.sesiones.cerrar(id));
    },

    invalidarUsuario(usuarioId) {
      for (const [id, entrada] of cache) {
        if (entrada.valida.usuario.id === usuarioId) {
          cache.delete(id);
        }
      }
    },
  };
}

/**
 * La sesión actual a partir del valor de la cookie: `null` si no hay cookie o
 * si no valida (`AUT-0002`). Cualquier otro error sigue de largo: una base
 * caída no es "no hay sesión". Es el helper del lado del servidor que la app
 * (y la protección del panel, F0-32) usa para saber quién está.
 */
export async function sesionDesdeCookie(
  valor: string | undefined,
  casos: Pick<CasosUsoSesion, "validarSesion">,
): Promise<SesionValida | null> {
  if (valor === undefined || valor === "") {
    return null;
  }
  try {
    return await casos.validarSesion(valor);
  } catch (error) {
    // Por nombre y no con `instanceof`: en el build de Next la clase puede
    // venir de otro chunk y `instanceof` da falso (la página tiraba 500 con
    // una sesión vencida en vez de mandar a ingresar).
    if (
      error instanceof Error &&
      error.name === "ErrorSistema" &&
      (error as Error & { readonly codigo?: unknown }).codigo === "AUT-0002"
    ) {
      return null;
    }
    throw error;
  }
}
