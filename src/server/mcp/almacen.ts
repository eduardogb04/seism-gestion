/** `AlmacenOauth` sobre Prisma, y las lecturas y el log de las conexiones de IA. */

import { armado } from "../../infraestructura/arranque/armado.ts";
import type { Rol } from "../../puertos/repositorios/usuarios.ts";
import type { AlmacenOauth } from "./oauth.ts";

export function almacenPrisma(): AlmacenOauth {
  const { prisma } = armado();
  return {
    async crearCliente({ nombre, redirectUris }, ahora) {
      const fila = await prisma.mcpCliente.create({
        data: { nombre, redirectUris: [...redirectUris], creadoEn: ahora },
      });
      return fila.id;
    },
    async cliente(id) {
      if (!ES_UUID.test(id)) {
        return null;
      }
      const fila = await prisma.mcpCliente.findUnique({ where: { id } });
      if (fila === null) {
        return null;
      }
      const uris = Array.isArray(fila.redirectUris)
        ? fila.redirectUris.filter((u): u is string => typeof u === "string")
        : [];
      return { id: fila.id, nombre: fila.nombre, redirectUris: uris };
    },
    async guardarCodigo(codigo) {
      await prisma.mcpCodigo.create({ data: { ...codigo } });
    },
    async consumirCodigo(hash, ahora) {
      const { count } = await prisma.mcpCodigo.updateMany({
        where: { hash, usadoEn: null },
        data: { usadoEn: ahora },
      });
      if (count === 0) {
        return null;
      }
      const fila = await prisma.mcpCodigo.findUnique({ where: { hash } });
      return fila === null
        ? null
        : {
            hash: fila.hash,
            clienteId: fila.clienteId,
            usuarioId: fila.usuarioId,
            redirectUri: fila.redirectUri,
            codeChallenge: fila.codeChallenge,
            resource: fila.resource,
            expiraEn: fila.expiraEn,
          };
    },
    async guardarToken(token) {
      await prisma.mcpToken.create({ data: { ...token } });
    },
    async token(hash) {
      const fila = await prisma.mcpToken.findUnique({ where: { hash } });
      if (fila === null) {
        return null;
      }
      return {
        hash: fila.hash,
        tipo: fila.tipo === "acceso" ? "acceso" : "renovacion",
        clienteId: fila.clienteId,
        usuarioId: fila.usuarioId,
        resource: fila.resource,
        creadoEn: fila.creadoEn,
        expiraEn: fila.expiraEn,
        revocadoEn: fila.revocadoEn,
      };
    },
    async revocarToken(hash, ahora) {
      const { count } = await prisma.mcpToken.updateMany({
        where: { hash, revocadoEn: null },
        data: { revocadoEn: ahora },
      });
      return count > 0;
    },
    async revocarDe(usuarioId, clienteId, ahora) {
      await prisma.mcpToken.updateMany({
        where: { usuarioId, clienteId, revocadoEn: null },
        data: { revocadoEn: ahora },
      });
    },
    async usuario(id) {
      const fila = await prisma.usuario.findUnique({ where: { id } });
      if (fila === null) {
        return null;
      }
      return {
        id: fila.id,
        activo: fila.estado === "activo" && fila.eliminadoEn === null,
        rol: fila.rol as Rol,
      };
    },
    async anotarUso(hash, ahora) {
      await prisma.mcpToken.update({
        where: { hash },
        data: { ultimoUso: ahora },
      });
    },
  };
}

const ES_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function registrarLlamada(datos: {
  usuarioId: string;
  clienteId: string;
  operacion: string;
  tipo: string;
  ok: boolean;
  codigo: string | null;
  duracionMs: number;
}): Promise<void> {
  await armado().prisma.mcpLlamada.create({
    data: { ...datos, creadoEn: new Date() },
  });
}

export type ConexionDeIa = {
  readonly clienteId: string;
  readonly cliente: string;
  readonly usuarioId: string;
  readonly usuario: string;
  readonly conectadoEn: Date;
  readonly ultimoUso: Date | null;
};

/** Las conexiones vigentes (con algún token de renovación sin revocar ni vencer), de un usuario o de todos. */
export async function conexionesVigentes(
  usuarioId: string | null,
  ahora: Date,
): Promise<readonly ConexionDeIa[]> {
  const { prisma } = armado();
  const tokens = await prisma.mcpToken.findMany({
    where: {
      revocadoEn: null,
      expiraEn: { gt: ahora },
      ...(usuarioId === null ? {} : { usuarioId }),
    },
    include: { cliente: true },
  });
  const grupos = new Map<string, ConexionDeIa>();
  for (const t of tokens) {
    const clave = `${t.usuarioId}|${t.clienteId}`;
    const previa = grupos.get(clave);
    const uso = t.ultimoUso;
    grupos.set(clave, {
      clienteId: t.clienteId,
      cliente: t.cliente.nombre,
      usuarioId: t.usuarioId,
      usuario: previa?.usuario ?? "",
      conectadoEn:
        previa === undefined || t.creadoEn < previa.conectadoEn
          ? t.creadoEn
          : previa.conectadoEn,
      ultimoUso:
        uso === null
          ? (previa?.ultimoUso ?? null)
          : previa?.ultimoUso == null || uso > previa.ultimoUso
            ? uso
            : previa.ultimoUso,
    });
  }
  const ids = [...new Set([...grupos.values()].map((g) => g.usuarioId))];
  const usuarios = await prisma.usuario.findMany({
    where: { id: { in: ids } },
    select: { id: true, email: true },
  });
  const emails = new Map(usuarios.map((u) => [u.id, u.email]));
  return [...grupos.values()]
    .map((g) => ({ ...g, usuario: emails.get(g.usuarioId) ?? "" }))
    .sort((a, b) => b.conectadoEn.getTime() - a.conectadoEn.getTime());
}
