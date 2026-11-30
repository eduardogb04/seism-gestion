/**
 * Casos de uso de usuarios (F0-30, ADR 0024, R14): `darDeAlta`, `editar`,
 * `reactivar`, `revocar` y `cambiarRol`. Todos:
 *
 * - reciben un `Actor` obligatorio (F0-22) y solo los ejecuta una persona
 *   **administradora y activa** (`AUT-0003` si no);
 * - corren **enteros en una transacción** (`Transaccional`): el cambio del
 *   usuario, el cierre de sus sesiones y el registro de auditoría quedan
 *   todos o ninguno;
 * - dejan un `RegistroAuditoria` con `antes` y `despues`, con la fecha del
 *   reloj inyectado: lo escribe el repositorio, que recibe el `Actor` (F0-33,
 *   ADR 0029), en la misma transacción.
 *
 * `listar` (F0-32) devuelve todos los usuarios, también los revocados.
 *
 * `revocar` y `cambiarRol` bloquean primero a los administradores activos:
 * nunca dejan el sistema sin uno (`AUT-0004`), tampoco con dos cambios al
 * mismo tiempo. Una vez confirmada la transacción, le avisan a `sesiones` que
 * olvide la caché de ese usuario (F0-32, ADR 0028): el corte de una sesión
 * revocada o de un rol cambiado se ve en la siguiente request.
 */

import type { Actor } from "../../dominio/compartido/actor.ts";
import {
  crearAuditable,
  marcarActualizado,
} from "../../dominio/compartido/auditable.ts";
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import {
  type Identificador,
  identificadorDesde,
} from "../../dominio/compartido/identificador.ts";
import {
  diferenciaEnMilisegundos,
  type FechaHora,
  type Reloj,
} from "../../dominio/compartido/reloj.ts";
import type { GeneradorId } from "../../puertos/generador-id.ts";
import type {
  RepositoriosEnTransaccion,
  Transaccional,
} from "../../puertos/repositorios/transaccion.ts";
import type {
  DatosUsuario,
  Rol,
  Usuario,
} from "../../puertos/repositorios/usuarios.ts";
import {
  exigirAdministrador,
  exigirQueNoSeaElUltimoAdministrador,
  exigirUsuario,
  normalizarEmail,
} from "./reglas.ts";

export type DependenciasUsuarios = {
  readonly transaccional: Transaccional;
  readonly reloj: Reloj;
  readonly generadorId: GeneradorId;
  /** Los casos de uso de sesión de este proceso: de ahí sale la caché a invalidar. */
  readonly sesiones: {
    invalidarUsuario(usuarioId: Identificador<"Usuario">): void;
  };
};

/** Un usuario de la lista, con cuándo entró por última vez (`null`: nunca). */
export type UsuarioListado = {
  readonly usuario: Usuario;
  readonly ultimoIngreso: FechaHora | null;
  /** Cuánto pasó desde ese ingreso, en milisegundos; `null` si nunca entró. */
  readonly haceMs: number | null;
};

/** Lo que carga el administrador al dar de alta (el nombre ya viene validado). */
export type DatosDeAlta = {
  readonly nombre: string;
  readonly email: string;
  readonly rol: Rol;
};

export type CasosUsoUsuarios = {
  /** Todos los usuarios, por email. `AUT-0003` si `actor` no es un administrador activo. */
  listar(actor: Actor): Promise<readonly UsuarioListado[]>;
  /** Da de alta un usuario activo. `AUT-0005` si el email ya existe; `AUT-0007` si no es un email. */
  darDeAlta(actor: Actor, datos: DatosDeAlta): Promise<Usuario>;
  /**
   * Cambia el nombre y el rol de un usuario. Con el mismo nombre y rol, no
   * cambia nada. `AUT-0004` si lo pasa a operador siendo el último administrador.
   */
  editar(
    actor: Actor,
    usuarioId: Identificador<"Usuario">,
    datos: { readonly nombre: string; readonly rol: Rol },
  ): Promise<Usuario>;
  /**
   * Cierra todas las sesiones del usuario sin revocarlo: tiene que volver a
   * entrar (R14). Dice cuántas cerró. `AUT-0006` si no existe.
   */
  cerrarSesiones(
    actor: Actor,
    usuarioId: Identificador<"Usuario">,
  ): Promise<number>;
  /** Vuelve a activar a un revocado (R14). Si ya estaba activo, no cambia nada. */
  reactivar(
    actor: Actor,
    usuarioId: Identificador<"Usuario">,
  ): Promise<Usuario>;
  /**
   * Revoca al usuario y cierra todas sus sesiones. Si ya estaba revocado, no
   * cambia nada. `AUT-0006` si no existe.
   */
  revocar(actor: Actor, usuarioId: Identificador<"Usuario">): Promise<Usuario>;
  /** Cambia el rol. Al mismo rol, no cambia nada. `AUT-0006` si no existe. */
  cambiarRol(
    actor: Actor,
    usuarioId: Identificador<"Usuario">,
    rol: Rol,
  ): Promise<Usuario>;
};

export function crearCasosUsoUsuarios({
  transaccional,
  reloj,
  generadorId,
  sesiones,
}: DependenciasUsuarios): CasosUsoUsuarios {
  /** Aplica `cambios`, cierra las sesiones si se revoca y guarda (el repositorio audita). */
  async function actualizar(
    repos: RepositoriosEnTransaccion,
    actor: Actor,
    usuario: Usuario,
    cambios: Partial<DatosUsuario>,
  ): Promise<Usuario> {
    const actualizado = marcarActualizado(
      usuario,
      { ...usuario.valor, ...cambios },
      actor,
      reloj,
    );
    if (!actualizado.ok) {
      throw nuevoError(catalogo.DOM_0007, { usuarioId: usuario.valor.id });
    }
    if (cambios.estado === "revocado") {
      await repos.sesiones.cerrarTodasDe(usuario.valor.id);
    }
    await repos.usuarios.actualizar(actor, actualizado.valor, "actualizar");
    return actualizado.valor;
  }

  return {
    listar(actor) {
      return transaccional.ejecutar(async (repos) => {
        await exigirAdministrador(repos.usuarios, actor);
        const [usuarios, ingresos] = await Promise.all([
          repos.usuarios.listar(),
          repos.usuarios.ultimosIngresos(),
        ]);
        const ahora = reloj.ahora();
        return usuarios.map((usuario) => {
          const ultimoIngreso = ingresos.get(usuario.valor.id) ?? null;
          return {
            usuario,
            ultimoIngreso,
            haceMs:
              ultimoIngreso === null
                ? null
                : diferenciaEnMilisegundos(ahora, ultimoIngreso),
          };
        });
      });
    },

    darDeAlta(actor, { nombre, email, rol }) {
      return transaccional.ejecutar(async (repos) => {
        await exigirAdministrador(repos.usuarios, actor);
        const normalizado = normalizarEmail(email);
        if ((await repos.usuarios.buscarPorEmail(normalizado)) !== null) {
          throw nuevoError(catalogo.AUT_0005, {});
        }
        const usuario = crearAuditable<DatosUsuario>(
          {
            id: identificadorDesde<"Usuario">(generadorId.generar()),
            email: normalizado,
            nombre,
            rol,
            estado: "activo",
          },
          actor,
          reloj,
        );
        await repos.usuarios.crear(actor, usuario);
        return usuario;
      });
    },

    async revocar(actor, usuarioId) {
      const revocado = await transaccional.ejecutar(async (repos) => {
        const administradores =
          await repos.usuarios.bloquearAdministradoresActivos();
        await exigirAdministrador(repos.usuarios, actor);
        const usuario = await exigirUsuario(repos.usuarios, usuarioId);
        if (usuario.valor.estado === "revocado") {
          return usuario;
        }
        exigirQueNoSeaElUltimoAdministrador(usuario, administradores);
        return actualizar(repos, actor, usuario, { estado: "revocado" });
      });
      sesiones.invalidarUsuario(usuarioId);
      return revocado;
    },

    async editar(actor, usuarioId, { nombre, rol }) {
      const editado = await transaccional.ejecutar(async (repos) => {
        const administradores =
          await repos.usuarios.bloquearAdministradoresActivos();
        await exigirAdministrador(repos.usuarios, actor);
        const usuario = await exigirUsuario(repos.usuarios, usuarioId);
        if (usuario.valor.nombre === nombre && usuario.valor.rol === rol) {
          return usuario;
        }
        if (rol === "operador" && usuario.valor.rol !== "operador") {
          exigirQueNoSeaElUltimoAdministrador(usuario, administradores);
        }
        return actualizar(repos, actor, usuario, { nombre, rol });
      });
      sesiones.invalidarUsuario(usuarioId);
      return editado;
    },

    async cerrarSesiones(actor, usuarioId) {
      const cerradas = await transaccional.ejecutar(async (repos) => {
        await exigirAdministrador(repos.usuarios, actor);
        await exigirUsuario(repos.usuarios, usuarioId);
        return repos.sesiones.cerrarTodasDe(usuarioId);
      });
      sesiones.invalidarUsuario(usuarioId);
      return cerradas;
    },

    async reactivar(actor, usuarioId) {
      return transaccional.ejecutar(async (repos) => {
        await exigirAdministrador(repos.usuarios, actor);
        const usuario = await exigirUsuario(repos.usuarios, usuarioId);
        if (usuario.valor.estado === "activo") {
          return usuario;
        }
        return actualizar(repos, actor, usuario, { estado: "activo" });
      });
    },

    async cambiarRol(actor, usuarioId, rol) {
      const cambiado = await transaccional.ejecutar(async (repos) => {
        const administradores =
          await repos.usuarios.bloquearAdministradoresActivos();
        await exigirAdministrador(repos.usuarios, actor);
        const usuario = await exigirUsuario(repos.usuarios, usuarioId);
        if (usuario.valor.rol === rol) {
          return usuario;
        }
        if (rol === "operador") {
          exigirQueNoSeaElUltimoAdministrador(usuario, administradores);
        }
        return actualizar(repos, actor, usuario, { rol });
      });
      sesiones.invalidarUsuario(usuarioId);
      return cambiado;
    },
  };
}
