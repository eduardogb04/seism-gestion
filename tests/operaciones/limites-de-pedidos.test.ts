import { PHASE_PRODUCTION_SERVER } from "next/constants.js";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server.js";
import { NextRequest } from "next/server.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import configuracion from "../../next.config.ts";
import { POST as registro } from "../../src/app/oauth/registro/route.ts";
import { POST as token } from "../../src/app/oauth/token/route.ts";
import { config, proxy } from "../../src/proxy.ts";
import { canjear, emitirCodigo } from "../../src/server/mcp/oauth.ts";
import { atenderMcp } from "../../src/server/mcp/pedido.ts";
import { TOPE_DE_CUERPO_CHICO } from "../../src/server/topes-de-cuerpo.ts";
import { almacenEnMemoria, USUARIO } from "./_almacen-memoria.ts";

let memoria = almacenEnMemoria();
vi.mock("../../src/server/mcp/almacen.ts", () => ({
  almacenPrisma: () => memoria.almacen,
  registrarLlamada: async () => undefined,
}));

const BASE = "http://gestion.ejemplo.test";
const REDIRECT = "http://localhost:6274/callback";

beforeEach(() => {
  memoria = almacenEnMemoria();
});

/** Un POST con el cuerpo como flujo: sin `Content-Length` salvo que se lo pongan. */
function enFlujo(
  ruta: string,
  bytes: number,
  cabeceras: Record<string, string> = {},
) {
  let enviados = 0;
  const estado = { leidos: 0 };
  const cuerpo = new ReadableStream<Uint8Array>(
    {
      pull(c) {
        if (enviados >= bytes) {
          c.close();
          return;
        }
        const n = Math.min(16 * 1024, bytes - enviados);
        enviados += n;
        estado.leidos += n;
        c.enqueue(new Uint8Array(n).fill(97));
      },
    },
    { highWaterMark: 0 },
  );
  const pedido = new Request(`${BASE}${ruta}`, {
    method: "POST",
    headers: cabeceras,
    body: cuerpo,
    duplex: "half",
  } as RequestInit);
  return { pedido, estado };
}

describe("tope de cuerpo en OAuth", () => {
  for (const [nombre, ruta, atender] of [
    ["token", "/oauth/token", token],
    ["registro", "/oauth/registro", registro],
  ] as const) {
    it(`${nombre}: con Content-Length grande, 413 sin leer`, async () => {
      const { pedido, estado } = enFlujo(ruta, 10 * 1024 * 1024, {
        "content-length": String(10 * 1024 * 1024),
      });
      const r = await atender(pedido);
      expect(r.status).toBe(413);
      expect(await r.json()).toMatchObject({ error: "invalid_request" });
      expect(estado.leidos).toBe(0);
    });

    it(`${nombre}: sin Content-Length o mintiendo, corta al pasarse`, async () => {
      const casos: Record<string, string>[] = [{}, { "content-length": "10" }];
      for (const cabeceras of casos) {
        const { pedido, estado } = enFlujo(ruta, 10 * 1024 * 1024, cabeceras);
        expect((await atender(pedido)).status).toBe(413);
        expect(estado.leidos).toBeLessThan(2 * TOPE_DE_CUERPO_CHICO);
      }
    });
  }

  it("un registro y un canje normales siguen andando", async () => {
    const r = await registro(
      new Request(`${BASE}/oauth/registro`, {
        method: "POST",
        body: JSON.stringify({ redirect_uris: [REDIRECT] }),
      }),
    );
    expect(r.status).toBe(201);
    const t = await token(
      new Request(`${BASE}/oauth/token`, {
        method: "POST",
        body: new URLSearchParams({ grant_type: "otro" }),
      }),
    );
    expect(t.status).toBe(400);
    expect(await t.json()).toMatchObject({ error: "unsupported_grant_type" });
  });
});

describe("tope de cuerpo en /api/mcp", () => {
  async function bearer(): Promise<string> {
    const ahora = new Date();
    const clientId = await memoria.almacen.crearCliente(
      { nombre: "Claude", redirectUris: [REDIRECT] },
      ahora,
    );
    const { createHash } = await import("node:crypto");
    const verificador = "v".repeat(43);
    const codigo = await emitirCodigo(
      memoria.almacen,
      {
        cliente: { id: clientId, nombre: "Claude", redirectUris: [REDIRECT] },
        redirectUri: REDIRECT,
        codeChallenge: createHash("sha256")
          .update(verificador)
          .digest("base64url"),
        state: null,
        resource: `${BASE}/api/mcp`,
      },
      USUARIO.id,
      ahora,
    );
    const r = await canjear(
      memoria.almacen,
      new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        code: codigo,
        code_verifier: verificador,
        redirect_uri: REDIRECT,
      }),
      `${BASE}/api/mcp`,
      ahora,
    );
    if (!r.ok) throw new Error(r.error.descripcion);
    return r.valor.access_token;
  }
  const cabeceras = (t: string) => ({
    authorization: `Bearer ${t}`,
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  });

  it("autenticado y con más de 2 MB: 413", async () => {
    const { pedido } = enFlujo(
      "/api/mcp",
      3 * 1024 * 1024,
      cabeceras(await bearer()),
    );
    expect((await atenderMcp(pedido)).status).toBe(413);
  });

  it("sin Bearer válido, 401 sin leer el cuerpo", async () => {
    const { pedido, estado } = enFlujo("/api/mcp", 3 * 1024 * 1024);
    expect((await atenderMcp(pedido)).status).toBe(401);
    expect(estado.leidos).toBe(0);
  });

  it("un pedido normal, y GET y DELETE, los sigue atendiendo el transporte", async () => {
    const t = await bearer();
    const r = await atenderMcp(
      new Request(`${BASE}/api/mcp`, {
        method: "POST",
        headers: cabeceras(t),
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
    );
    expect(r.status).toBe(200);
    expect(await r.json()).toHaveProperty("result.tools");
    for (const method of ["GET", "DELETE"]) {
      const otro = await atenderMcp(
        new Request(`${BASE}/api/mcp`, { method, headers: cabeceras(t) }),
      );
      expect(otro.status).not.toBe(401);
      expect(otro.status).not.toBe(413);
      await otro.body?.cancel();
    }
  });
});

describe("proxy: tamaño y cookie", () => {
  const COOKIE = `__Host-seism_sesion=${"a".repeat(43)}`;
  const pedir = (
    ruta: string,
    method: string,
    largo: number,
    cookie?: string,
  ) =>
    proxy(
      new NextRequest(`${BASE}${ruta}`, {
        method,
        headers: {
          "content-length": String(largo),
          ...(cookie === undefined ? {} : { cookie }),
        },
      }),
    ).status;
  const MB = 1024 * 1024;

  it("solo un POST con sesión a una página admite un archivo", () => {
    expect(pedir("/documentos", "POST", 101 * MB, COOKIE)).toBe(200);
    expect(pedir("/documentos", "POST", 101 * MB + 1, COOKIE)).toBe(413);
    for (const method of ["PUT", "PATCH", "DELETE", "OPTIONS"]) {
      expect(pedir("/documentos", method, MB, COOKIE)).toBe(413);
    }
    for (const ruta of ["/ingresar", "/salir", "/api/salud"]) {
      expect(pedir(ruta, "POST", MB, COOKIE)).toBe(413);
      expect(pedir(ruta, "POST", 100)).toBe(200);
    }
    expect(pedir("/documentos", "POST", MB)).toBe(413);
  });

  it("una cookie sin forma de token es como no tener cookie", () => {
    for (const valor of ["x", "a".repeat(42), "a".repeat(44), "=".repeat(43)]) {
      const cookie = `__Host-seism_sesion=${valor}`;
      expect(pedir("/api/algo", "GET", 0, cookie)).toBe(401);
      expect(pedir("/documentos", "GET", 0, cookie)).toBe(307);
    }
    expect(pedir("/documentos", "GET", 0, COOKIE)).toBe(200);
  });

  it("las rutas que se cuidan solas quedan fuera, y solo ellas", () => {
    const corre = (ruta: string) =>
      unstable_doesMiddlewareMatch({ config, url: `${BASE}${ruta}` });
    for (const ruta of [
      "/oauth/token",
      "/oauth/registro",
      "/api/mcp",
      "/api/subidas/abc",
      "/api/subidas/abc?t=x",
    ]) {
      expect(corre(ruta), ruta).toBe(false);
    }
    for (const ruta of [
      "/",
      "/documentos",
      "/oauth/autorizar",
      "/oauth/token/x",
      "/oauth/tokens",
      "/api/mcp2",
      "/api/subidas",
      "/api/subidas/abc/x",
    ]) {
      expect(corre(ruta), ruta).toBe(true);
    }
  });
});

describe("configuración", () => {
  it("apaga el optimizador de imágenes", () => {
    // El segundo valor evita que Next cree `.next/cache/images` antes de responder 404.
    expect(configuracion(PHASE_PRODUCTION_SERVER).images).toMatchObject({
      unoptimized: true,
      maximumDiskCacheSize: 0,
    });
  });
});
