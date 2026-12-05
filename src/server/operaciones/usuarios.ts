/** Operaciones de usuarios. Los permisos los sigue decidiendo el caso de uso. */

import { z } from "zod";
import {
  esquemaEmail,
  esquemaNombre,
  esquemaRol,
  esquemaUsuarioId,
} from "../../casos-uso/usuarios/formularios.ts";
import { identificadorDesde } from "../../dominio/compartido/identificador.ts";
import { formatearISO } from "../../dominio/compartido/reloj.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import { definirOperacion, type Operacion } from "./operacion.ts";

const idDe = (usuarioId: string) => identificadorDesde<"Usuario">(usuarioId);

const SOLO_ID = z.object({ usuarioId: esquemaUsuarioId }).strict();

export const listarUsuarios = definirOperacion({
  nombre: "usuarios.listar",
  descripcion:
    "Lista todos los usuarios del sistema, también los revocados, con su rol y su último ingreso. Solo para administradores.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object({}).strict(),
  async ejecutar({ actor }) {
    const usuarios = await armado().usuarios.listar(actor);
    return usuarios.map(({ usuario, ultimoIngreso }) => ({
      id: String(usuario.valor.id),
      nombre: usuario.valor.nombre,
      email: usuario.valor.email,
      rol: usuario.valor.rol,
      activo: usuario.valor.estado === "activo",
      ultimoIngreso:
        ultimoIngreso === null ? null : formatearISO(ultimoIngreso),
    }));
  },
});

export const darDeAltaUsuario = definirOperacion({
  nombre: "usuarios.dar_de_alta",
  descripcion:
    "Da de alta un usuario con su email de Google, su nombre y su rol (administrador u operador). Solo para administradores; el email no puede estar repetido.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      nombre: esquemaNombre,
      email: esquemaEmail,
      rol: esquemaRol,
    })
    .strict(),
  async ejecutar({ actor }, datos) {
    const usuario = await armado().usuarios.darDeAlta(actor, datos);
    return { id: String(usuario.valor.id) };
  },
});

export const editarUsuario = definirOperacion({
  nombre: "usuarios.editar",
  descripcion:
    "Cambia el nombre y el rol de un usuario (el email no se cambia). Solo para administradores; no se puede dejar el sistema sin administradores.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      usuarioId: esquemaUsuarioId,
      nombre: esquemaNombre,
      rol: esquemaRol,
    })
    .strict(),
  async ejecutar({ actor }, { usuarioId, nombre, rol }) {
    await armado().usuarios.editar(actor, idDe(usuarioId), { nombre, rol });
    return { ok: true as const };
  },
});

export const revocarUsuario = definirOperacion({
  nombre: "usuarios.revocar",
  descripcion:
    "Revoca a un usuario: deja de poder entrar y se le cierran las sesiones. Se puede deshacer con usuarios.reactivar. Pedir confirmación antes. Solo para administradores.",
  tipo: "destructiva",
  usaIa: false,
  entrada: SOLO_ID,
  async ejecutar({ actor }, { usuarioId }) {
    await armado().usuarios.revocar(actor, idDe(usuarioId));
    return { ok: true as const };
  },
});

export const reactivarUsuario = definirOperacion({
  nombre: "usuarios.reactivar",
  descripcion:
    "Vuelve a habilitar a un usuario revocado para que pueda entrar. Solo para administradores.",
  tipo: "escritura",
  usaIa: false,
  entrada: SOLO_ID,
  async ejecutar({ actor }, { usuarioId }) {
    await armado().usuarios.reactivar(actor, idDe(usuarioId));
    return { ok: true as const };
  },
});

export const cerrarSesionesDeUsuario = definirOperacion({
  nombre: "usuarios.cerrar_sesiones",
  descripcion:
    "Cierra todas las sesiones abiertas de un usuario sin revocarlo: tiene que volver a entrar. Solo para administradores.",
  tipo: "escritura",
  usaIa: false,
  entrada: SOLO_ID,
  async ejecutar({ actor }, { usuarioId }) {
    await armado().usuarios.cerrarSesiones(actor, idDe(usuarioId));
    return { ok: true as const };
  },
});

export const OPERACIONES_DE_USUARIOS: readonly Operacion[] = [
  listarUsuarios,
  darDeAltaUsuario,
  editarUsuario,
  revocarUsuario,
  reactivarUsuario,
  cerrarSesionesDeUsuario,
];
