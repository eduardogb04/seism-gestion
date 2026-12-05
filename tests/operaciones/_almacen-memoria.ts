import { randomUUID } from "node:crypto";
import type {
  AlmacenOauth,
  ClienteOauth,
  CodigoGuardado,
  TokenGuardado,
  UsuarioDeToken,
} from "../../src/server/mcp/oauth.ts";

export const USUARIO: UsuarioDeToken = {
  id: "11111111-1111-4111-8111-111111111111",
  activo: true,
  rol: "operador",
};

/** Un `AlmacenOauth` en memoria, para probar OAuth sin base. */
export function almacenEnMemoria() {
  const clientes = new Map<string, ClienteOauth>();
  const codigos = new Map<string, CodigoGuardado & { usado: boolean }>();
  const tokens = new Map<string, TokenGuardado>();
  const usuario = { ...USUARIO } as {
    -readonly [K in keyof UsuarioDeToken]: UsuarioDeToken[K];
  };
  const almacen: AlmacenOauth = {
    async crearCliente({ nombre, redirectUris }) {
      const id = randomUUID();
      clientes.set(id, { id, nombre, redirectUris });
      return id;
    },
    async cliente(id) {
      return clientes.get(id) ?? null;
    },
    async guardarCodigo(c) {
      codigos.set(c.hash, { ...c, usado: false });
    },
    async consumirCodigo(hash) {
      const c = codigos.get(hash);
      if (c === undefined || c.usado) {
        return null;
      }
      c.usado = true;
      return c;
    },
    async guardarToken(t) {
      tokens.set(t.hash, t);
    },
    async token(hash) {
      return tokens.get(hash) ?? null;
    },
    async revocarToken(hash, ahora) {
      const t = tokens.get(hash);
      if (t === undefined || t.revocadoEn !== null) {
        return false;
      }
      tokens.set(hash, { ...t, revocadoEn: ahora });
      return true;
    },
    async revocarDe(usuarioId, clienteId, ahora) {
      for (const [h, t] of tokens) {
        if (
          t.usuarioId === usuarioId &&
          t.clienteId === clienteId &&
          t.revocadoEn === null
        ) {
          tokens.set(h, { ...t, revocadoEn: ahora });
        }
      }
    },
    async usuario(id) {
      return id === usuario.id ? { ...usuario } : null;
    },
    async anotarUso() {},
  };
  return { almacen, usuario, tokens };
}
