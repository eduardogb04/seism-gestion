import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { volverValido } from "../../src/app/(auth)/volver.ts";
import {
  autenticarBearer,
  bearerDe,
  canjear,
  crearLimiteDeRegistros,
  emitirCodigo,
  recursoDe,
  registrarCliente,
  validarPedido,
} from "../../src/server/mcp/oauth.ts";
import { almacenEnMemoria, USUARIO } from "./_almacen-memoria.ts";

const RECURSO = recursoDe("https://gestion.ejemplo.test");
const REDIRECT = "http://localhost:6274/callback";
const AHORA = new Date("2026-12-05T12:00:00Z");

function par() {
  const verificador = randomBytes(32).toString("base64url");
  const desafio = createHash("sha256").update(verificador).digest("base64url");
  return { verificador, desafio };
}

async function conCodigo() {
  const m = almacenEnMemoria();
  const registro = await registrarCliente(
    m.almacen,
    { client_name: "Claude", redirect_uris: [REDIRECT] },
    AHORA,
  );
  if (!registro.ok) throw new Error("registro");
  const { verificador, desafio } = par();
  const pedido = await validarPedido(
    m.almacen,
    {
      clientId: registro.valor.clientId,
      redirectUri: REDIRECT,
      responseType: "code",
      codeChallenge: desafio,
      codeChallengeMethod: "S256",
      state: "xyz",
      resource: RECURSO,
    },
    RECURSO,
  );
  if (!pedido.ok) throw new Error("pedido");
  const codigo = await emitirCodigo(m.almacen, pedido.valor, USUARIO.id, AHORA);
  const forma = (extra: Record<string, string> = {}) =>
    new URLSearchParams({
      grant_type: "authorization_code",
      client_id: registro.valor.clientId,
      code: codigo,
      code_verifier: verificador,
      redirect_uri: REDIRECT,
      ...extra,
    });
  return { m, clientId: registro.valor.clientId, forma, verificador };
}

describe("registro de clientes", () => {
  it("acepta https y localhost, rechaza el resto", async () => {
    const { almacen } = almacenEnMemoria();
    const ok = (uris: unknown) =>
      registrarCliente(
        almacen,
        { client_name: "X", redirect_uris: uris },
        AHORA,
      );
    expect((await ok(["https://claude.ai/cb"])).ok).toBe(true);
    expect((await ok(["http://127.0.0.1:3000/cb"])).ok).toBe(true);
    expect((await ok(["http://claude.ai/cb"])).ok).toBe(false);
    expect((await ok(["javascript:alert(1)"])).ok).toBe(false);
    expect((await ok([])).ok).toBe(false);
  });

  it("20 registros por IP y hora", () => {
    const permitido = crearLimiteDeRegistros();
    for (let i = 0; i < 20; i++) expect(permitido("1.1.1.1", AHORA)).toBe(true);
    expect(permitido("1.1.1.1", AHORA)).toBe(false);
    expect(permitido("2.2.2.2", AHORA)).toBe(true);
    expect(permitido("1.1.1.1", new Date(AHORA.getTime() + 61 * 60_000))).toBe(
      true,
    );
  });
});

describe("pedido de autorización", () => {
  it("exige redirect_uri exacta, S256 y el resource de este servidor", async () => {
    const m = almacenEnMemoria();
    const r = await registrarCliente(
      m.almacen,
      { redirect_uris: [REDIRECT] },
      AHORA,
    );
    if (!r.ok) throw new Error("registro");
    const base = {
      clientId: r.valor.clientId,
      redirectUri: REDIRECT,
      responseType: "code",
      codeChallenge: par().desafio,
      codeChallengeMethod: "S256",
      state: null,
      resource: null,
    };
    expect((await validarPedido(m.almacen, base, RECURSO)).ok).toBe(true);
    const otraUri = await validarPedido(
      m.almacen,
      { ...base, redirectUri: `${REDIRECT}/x` },
      RECURSO,
    );
    expect(otraUri.ok).toBe(false);
    expect(!otraUri.ok && otraUri.aCliente).toBe(false);
    expect(
      (
        await validarPedido(
          m.almacen,
          { ...base, codeChallengeMethod: "plain" },
          RECURSO,
        )
      ).ok,
    ).toBe(false);
    expect(
      (
        await validarPedido(
          m.almacen,
          { ...base, codeChallenge: null },
          RECURSO,
        )
      ).ok,
    ).toBe(false);
    expect(
      (
        await validarPedido(
          m.almacen,
          { ...base, resource: "https://otro.test/api/mcp" },
          RECURSO,
        )
      ).ok,
    ).toBe(false);
    expect(
      (await validarPedido(m.almacen, { ...base, clientId: null }, RECURSO)).ok,
    ).toBe(false);
  });
});

describe("canje del código", () => {
  it("con el verificador correcto emite acceso y renovación", async () => {
    const { m, forma } = await conCodigo();
    const r = await canjear(m.almacen, forma(), RECURSO, AHORA);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.token_type).toBe("Bearer");
    expect(r.valor.expires_in).toBe(3600);
    const quien = await autenticarBearer(
      m.almacen,
      r.valor.access_token,
      RECURSO,
      AHORA,
    );
    expect(quien?.usuarioId).toBe(USUARIO.id);
    // la renovación no sirve como acceso
    expect(
      await autenticarBearer(m.almacen, r.valor.refresh_token, RECURSO, AHORA),
    ).toBeNull();
  });

  it("verificador equivocado: invalid_grant", async () => {
    const { m, forma } = await conCodigo();
    const r = await canjear(
      m.almacen,
      forma({ code_verifier: par().verificador }),
      RECURSO,
      AHORA,
    );
    expect(!r.ok && r.error.error).toBe("invalid_grant");
  });

  it("código usado dos veces: invalid_grant", async () => {
    const { m, forma } = await conCodigo();
    expect((await canjear(m.almacen, forma(), RECURSO, AHORA)).ok).toBe(true);
    const otra = await canjear(m.almacen, forma(), RECURSO, AHORA);
    expect(!otra.ok && otra.error.error).toBe("invalid_grant");
  });

  it("redirect_uri distinta, cliente distinto o código vencido: rechazo", async () => {
    const a = await conCodigo();
    const r1 = await canjear(
      a.m.almacen,
      a.forma({ redirect_uri: "http://localhost:1/x" }),
      RECURSO,
      AHORA,
    );
    expect(!r1.ok && r1.error.error).toBe("invalid_grant");
    const b = await conCodigo();
    expect(
      (
        await canjear(
          b.m.almacen,
          b.forma({ client_id: "otro" }),
          RECURSO,
          AHORA,
        )
      ).ok,
    ).toBe(false);
    const c = await conCodigo();
    const tarde = new Date(AHORA.getTime() + 11 * 60_000);
    expect((await canjear(c.m.almacen, c.forma(), RECURSO, tarde)).ok).toBe(
      false,
    );
  });

  it("el refresh rota: el viejo ya no sirve y reusarlo corta la conexión", async () => {
    const { m, forma, clientId } = await conCodigo();
    const inicial = await canjear(m.almacen, forma(), RECURSO, AHORA);
    if (!inicial.ok) throw new Error("canje");
    const renovar = (token: string) =>
      canjear(
        m.almacen,
        new URLSearchParams({
          grant_type: "refresh_token",
          client_id: clientId,
          refresh_token: token,
        }),
        RECURSO,
        AHORA,
      );
    const segundo = await renovar(inicial.valor.refresh_token);
    expect(segundo.ok).toBe(true);
    if (!segundo.ok) return;
    const reuso = await renovar(inicial.valor.refresh_token);
    expect(!reuso.ok && reuso.error.error).toBe("invalid_grant");
    // el reuso revocó también lo emitido con la rotación
    expect(
      await autenticarBearer(
        m.almacen,
        segundo.valor.access_token,
        RECURSO,
        AHORA,
      ),
    ).toBeNull();
  });
});

describe("Bearer en cada llamada", () => {
  it("vence, y un usuario revocado o con otro rol se nota al instante", async () => {
    const { m, forma } = await conCodigo();
    const r = await canjear(m.almacen, forma(), RECURSO, AHORA);
    if (!r.ok) throw new Error("canje");
    const t = r.valor.access_token;
    expect((await autenticarBearer(m.almacen, t, RECURSO, AHORA))?.rol).toBe(
      "operador",
    );
    m.usuario.rol = "administrador";
    expect((await autenticarBearer(m.almacen, t, RECURSO, AHORA))?.rol).toBe(
      "administrador",
    );
    expect(
      await autenticarBearer(m.almacen, t, "https://otro.test/api/mcp", AHORA),
    ).toBeNull();
    expect(
      await autenticarBearer(
        m.almacen,
        t,
        RECURSO,
        new Date(AHORA.getTime() + 3601_000),
      ),
    ).toBeNull();
    m.usuario.activo = false;
    expect(await autenticarBearer(m.almacen, t, RECURSO, AHORA)).toBeNull();
    // y no puede renovar
    const ren = await canjear(
      m.almacen,
      new URLSearchParams({
        grant_type: "refresh_token",
        client_id: (await conCodigo()).clientId,
        refresh_token: r.valor.refresh_token,
      }),
      RECURSO,
      AHORA,
    );
    expect(ren.ok).toBe(false);
  });

  it("lee solo un Bearer bien formado", () => {
    expect(bearerDe("Bearer abc123")).toBe("abc123");
    expect(bearerDe("Basic abc")).toBeNull();
    expect(bearerDe(null)).toBeNull();
  });
});

describe("volver del login", () => {
  it("solo acepta la pantalla de consentimiento", () => {
    expect(volverValido("/oauth/autorizar?client_id=1&state=a")).toBe(
      "/oauth/autorizar?client_id=1&state=a",
    );
    for (const malo of [
      "https://malo.test/oauth/autorizar?x=1",
      "//malo.test/oauth/autorizar?x=1",
      "/servicios",
      "/oauth/autorizar",
      "/oauth/autorizar?x=\\\\malo.test",
      "/oauth/autorizar?x=1\r\nSet-Cookie: a=b",
      "",
      null,
      undefined,
    ]) {
      expect(volverValido(malo)).toBeNull();
    }
  });
});
