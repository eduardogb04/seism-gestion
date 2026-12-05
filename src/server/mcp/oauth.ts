/**
 * OAuth 2.1 del conector MCP (O5, DISENO_CONECTOR_MCP §3): el sistema es a la
 * vez servidor de autorización y de recursos. Registro dinámico (RFC 7591),
 * código con PKCE S256, token de acceso (1 h) y de renovación (30 días) que
 * rota. Todo token es opaco, de 32 bytes aleatorios, y en la base solo queda
 * su hash. Esta capa no sabe de Next ni de Prisma: habla con un `AlmacenOauth`.
 */

import { createHash, randomBytes } from "node:crypto";
import type { Rol } from "../../puertos/repositorios/usuarios.ts";

export const DURACION_CODIGO_MS = 10 * 60_000;
export const DURACION_ACCESO_S = 60 * 60;
export const DURACION_RENOVACION_S = 30 * 24 * 60 * 60;
export const REGISTROS_POR_IP_Y_HORA = 20;
const LARGO_MAXIMO_NOMBRE = 100;
const MAXIMO_REDIRECTS = 10;

export type ClienteOauth = {
  readonly id: string;
  readonly nombre: string;
  readonly redirectUris: readonly string[];
};

export type CodigoGuardado = {
  readonly hash: string;
  readonly clienteId: string;
  readonly usuarioId: string;
  readonly redirectUri: string;
  readonly codeChallenge: string;
  readonly resource: string;
  readonly expiraEn: Date;
};

export type TokenGuardado = {
  readonly hash: string;
  readonly tipo: "acceso" | "renovacion";
  readonly clienteId: string;
  readonly usuarioId: string;
  readonly resource: string;
  readonly creadoEn: Date;
  readonly expiraEn: Date;
  readonly revocadoEn: Date | null;
};

export type UsuarioDeToken = {
  readonly id: string;
  readonly activo: boolean;
  readonly rol: Rol;
};

export type AlmacenOauth = {
  crearCliente(
    datos: { nombre: string; redirectUris: readonly string[] },
    ahora: Date,
  ): Promise<string>;
  cliente(id: string): Promise<ClienteOauth | null>;
  guardarCodigo(codigo: CodigoGuardado): Promise<void>;
  /** Marca el código como usado y lo devuelve; `null` si no existe o ya se usó (atómico). */
  consumirCodigo(hash: string, ahora: Date): Promise<CodigoGuardado | null>;
  guardarToken(token: TokenGuardado): Promise<void>;
  token(hash: string): Promise<TokenGuardado | null>;
  /** Revoca un token vigente; `false` si ya estaba revocado (atómico). */
  revocarToken(hash: string, ahora: Date): Promise<boolean>;
  /** Revoca todos los tokens de un usuario con un cliente. */
  revocarDe(usuarioId: string, clienteId: string, ahora: Date): Promise<void>;
  usuario(id: string): Promise<UsuarioDeToken | null>;
  anotarUso(hash: string, ahora: Date): Promise<void>;
};

export type ErrorOauth = {
  readonly error:
    | "invalid_request"
    | "invalid_client"
    | "invalid_grant"
    | "unsupported_grant_type"
    | "invalid_target"
    | "invalid_redirect_uri"
    | "invalid_client_metadata";
  readonly descripcion: string;
};

export type Resultado<T> =
  | { readonly ok: true; readonly valor: T }
  | { readonly ok: false; readonly error: ErrorOauth };

const mal = (
  error: ErrorOauth["error"],
  descripcion: string,
): { ok: false; error: ErrorOauth } => ({
  ok: false,
  error: { error, descripcion },
});

export function hashDeToken(valor: string): string {
  return createHash("sha256").update(valor).digest("hex");
}

export function tokenAleatorio(): string {
  return randomBytes(32).toString("base64url");
}

/** PKCE S256: base64url(sha256(verificador)). */
export function desafioDe(verificador: string): string {
  return createHash("sha256").update(verificador).digest("base64url");
}

const VERIFICADOR = /^[A-Za-z0-9\-._~]{43,128}$/;
const DESAFIO = /^[A-Za-z0-9_-]{43}$/;

/** https, o http solo hacia la propia máquina (clientes locales). Nada más. */
export function redirectUriValida(uri: string): boolean {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  if (url.hash !== "" || url.username !== "" || url.password !== "") {
    return false;
  }
  if (url.protocol === "https:") {
    return true;
  }
  return (
    url.protocol === "http:" &&
    (url.hostname === "localhost" ||
      url.hostname === "127.0.0.1" ||
      url.hostname === "[::1]")
  );
}

/** El recurso protegido (el endpoint MCP) de una instalación. */
export function recursoDe(urlPublica: string): string {
  return `${urlPublica.replace(/\/$/, "")}/api/mcp`;
}

/** Límite de registros por IP y hora, en memoria. */
export function crearLimiteDeRegistros(
  maximo = REGISTROS_POR_IP_Y_HORA,
): (ip: string, ahora: Date) => boolean {
  const porIp = new Map<string, number[]>();
  return (ip, ahora) => {
    const desde = ahora.getTime() - 60 * 60_000;
    const vigentes = (porIp.get(ip) ?? []).filter((t) => t > desde);
    if (vigentes.length >= maximo) {
      porIp.set(ip, vigentes);
      return false;
    }
    vigentes.push(ahora.getTime());
    porIp.set(ip, vigentes);
    return true;
  };
}

/** RFC 7591: `client_name` y `redirect_uris`. Devuelve el `client_id`. */
export async function registrarCliente(
  almacen: AlmacenOauth,
  cuerpo: unknown,
  ahora: Date,
): Promise<
  Resultado<{ clientId: string; nombre: string; redirectUris: string[] }>
> {
  if (typeof cuerpo !== "object" || cuerpo === null) {
    return mal(
      "invalid_client_metadata",
      "El cuerpo tiene que ser un objeto JSON.",
    );
  }
  const { client_name: nombreCrudo, redirect_uris: uris } = cuerpo as Record<
    string,
    unknown
  >;
  if (
    !Array.isArray(uris) ||
    uris.length === 0 ||
    uris.length > MAXIMO_REDIRECTS
  ) {
    return mal("invalid_redirect_uri", "Faltan los redirect_uris.");
  }
  if (
    !uris.every(
      (u): u is string => typeof u === "string" && redirectUriValida(u),
    )
  ) {
    return mal(
      "invalid_redirect_uri",
      "Cada redirect_uri tiene que ser https, o http://localhost o http://127.0.0.1.",
    );
  }
  const nombre =
    typeof nombreCrudo === "string" && nombreCrudo.trim() !== ""
      ? nombreCrudo.trim().slice(0, LARGO_MAXIMO_NOMBRE)
      : "Cliente de IA";
  const redirectUris = [...new Set(uris)];
  const clientId = await almacen.crearCliente({ nombre, redirectUris }, ahora);
  return { ok: true, valor: { clientId, nombre, redirectUris } };
}

export type PedidoDeAutorizacion = {
  readonly clientId: string | null;
  readonly redirectUri: string | null;
  readonly responseType: string | null;
  readonly codeChallenge: string | null;
  readonly codeChallengeMethod: string | null;
  readonly state: string | null;
  readonly resource: string | null;
};

export type PedidoValido = {
  readonly cliente: ClienteOauth;
  readonly redirectUri: string;
  readonly codeChallenge: string;
  readonly state: string | null;
  readonly resource: string;
};

/**
 * Valida el pedido de autorización. Un error de `client_id` o de `redirect_uri`
 * NO se devuelve al cliente (`aCliente: false`): se le muestra a la persona.
 */
export async function validarPedido(
  almacen: AlmacenOauth,
  pedido: PedidoDeAutorizacion,
  recurso: string,
): Promise<
  | { readonly ok: true; readonly valor: PedidoValido }
  | {
      readonly ok: false;
      readonly aCliente: boolean;
      readonly error: ErrorOauth;
      readonly redirectUri: string | null;
      readonly state: string | null;
    }
> {
  const cliente =
    pedido.clientId === null ? null : await almacen.cliente(pedido.clientId);
  if (cliente === null) {
    return {
      ok: false,
      aCliente: false,
      redirectUri: null,
      state: null,
      error: { error: "invalid_client", descripcion: "Cliente desconocido." },
    };
  }
  if (
    pedido.redirectUri === null ||
    !cliente.redirectUris.includes(pedido.redirectUri)
  ) {
    return {
      ok: false,
      aCliente: false,
      redirectUri: null,
      state: null,
      error: {
        error: "invalid_redirect_uri",
        descripcion: "La redirect_uri no coincide con la registrada.",
      },
    };
  }
  const falla = (error: ErrorOauth["error"], descripcion: string) => ({
    ok: false as const,
    aCliente: true,
    error: { error, descripcion },
    redirectUri: pedido.redirectUri,
    state: pedido.state,
  });
  if (pedido.responseType !== "code") {
    return falla("invalid_request", "response_type tiene que ser code.");
  }
  if (
    pedido.codeChallenge === null ||
    pedido.codeChallengeMethod !== "S256" ||
    !DESAFIO.test(pedido.codeChallenge)
  ) {
    return falla(
      "invalid_request",
      "Hace falta PKCE con code_challenge_method=S256.",
    );
  }
  if (pedido.resource !== null && pedido.resource !== recurso) {
    return falla("invalid_target", "El resource no es el de este servidor.");
  }
  return {
    ok: true,
    valor: {
      cliente,
      redirectUri: pedido.redirectUri,
      codeChallenge: pedido.codeChallenge,
      state: pedido.state,
      resource: recurso,
    },
  };
}

/** La persona dijo «Permitir»: emite el código de un solo uso. */
export async function emitirCodigo(
  almacen: AlmacenOauth,
  pedido: PedidoValido,
  usuarioId: string,
  ahora: Date,
): Promise<string> {
  const codigo = tokenAleatorio();
  await almacen.guardarCodigo({
    hash: hashDeToken(codigo),
    clienteId: pedido.cliente.id,
    usuarioId,
    redirectUri: pedido.redirectUri,
    codeChallenge: pedido.codeChallenge,
    resource: pedido.resource,
    expiraEn: new Date(ahora.getTime() + DURACION_CODIGO_MS),
  });
  return codigo;
}

export type RespuestaDeToken = {
  readonly access_token: string;
  readonly token_type: "Bearer";
  readonly expires_in: number;
  readonly refresh_token: string;
};

async function emitirPar(
  almacen: AlmacenOauth,
  clienteId: string,
  usuarioId: string,
  resource: string,
  ahora: Date,
): Promise<RespuestaDeToken> {
  const acceso = tokenAleatorio();
  const renovacion = tokenAleatorio();
  const base = {
    clienteId,
    usuarioId,
    resource,
    creadoEn: ahora,
    revocadoEn: null,
  };
  await almacen.guardarToken({
    ...base,
    hash: hashDeToken(acceso),
    tipo: "acceso",
    expiraEn: new Date(ahora.getTime() + DURACION_ACCESO_S * 1000),
  });
  await almacen.guardarToken({
    ...base,
    hash: hashDeToken(renovacion),
    tipo: "renovacion",
    expiraEn: new Date(ahora.getTime() + DURACION_RENOVACION_S * 1000),
  });
  return {
    access_token: acceso,
    token_type: "Bearer",
    expires_in: DURACION_ACCESO_S,
    refresh_token: renovacion,
  };
}

function texto(forma: URLSearchParams, clave: string): string | null {
  const valor = forma.get(clave);
  return valor === null || valor === "" ? null : valor;
}

/** `POST /oauth/token`: `authorization_code` y `refresh_token`. */
export async function canjear(
  almacen: AlmacenOauth,
  forma: URLSearchParams,
  recurso: string,
  ahora: Date,
): Promise<Resultado<RespuestaDeToken>> {
  const grant = forma.get("grant_type");
  const clientId = texto(forma, "client_id");
  if (grant === "authorization_code") {
    const codigo = texto(forma, "code");
    const verificador = texto(forma, "code_verifier");
    const redirectUri = texto(forma, "redirect_uri");
    if (
      clientId === null ||
      codigo === null ||
      verificador === null ||
      redirectUri === null
    ) {
      return mal(
        "invalid_request",
        "Faltan client_id, code, code_verifier o redirect_uri.",
      );
    }
    const guardado = await almacen.consumirCodigo(hashDeToken(codigo), ahora);
    if (
      guardado === null ||
      guardado.expiraEn.getTime() <= ahora.getTime() ||
      guardado.clienteId !== clientId ||
      guardado.redirectUri !== redirectUri
    ) {
      return mal("invalid_grant", "El código no sirve.");
    }
    if (
      !VERIFICADOR.test(verificador) ||
      desafioDe(verificador) !== guardado.codeChallenge
    ) {
      return mal("invalid_grant", "El code_verifier no coincide.");
    }
    const resource = texto(forma, "resource");
    if (resource !== null && resource !== guardado.resource) {
      return mal("invalid_target", "El resource no coincide.");
    }
    const usuario = await almacen.usuario(guardado.usuarioId);
    if (usuario === null || !usuario.activo) {
      return mal("invalid_grant", "El usuario ya no tiene acceso.");
    }
    return {
      ok: true,
      valor: await emitirPar(
        almacen,
        guardado.clienteId,
        guardado.usuarioId,
        recurso,
        ahora,
      ),
    };
  }
  if (grant === "refresh_token") {
    const crudo = texto(forma, "refresh_token");
    if (clientId === null || crudo === null) {
      return mal("invalid_request", "Faltan client_id o refresh_token.");
    }
    const guardado = await almacen.token(hashDeToken(crudo));
    if (
      guardado === null ||
      guardado.tipo !== "renovacion" ||
      guardado.clienteId !== clientId
    ) {
      return mal("invalid_grant", "El refresh_token no sirve.");
    }
    if (guardado.revocadoEn !== null) {
      // Un token ya rotado que vuelve a aparecer: alguien lo copió. Se corta toda la conexión.
      await almacen.revocarDe(guardado.usuarioId, guardado.clienteId, ahora);
      return mal("invalid_grant", "El refresh_token no sirve.");
    }
    if (guardado.expiraEn.getTime() <= ahora.getTime()) {
      return mal("invalid_grant", "El refresh_token venció.");
    }
    const usuario = await almacen.usuario(guardado.usuarioId);
    if (usuario === null || !usuario.activo) {
      return mal("invalid_grant", "El usuario ya no tiene acceso.");
    }
    if (!(await almacen.revocarToken(guardado.hash, ahora))) {
      return mal("invalid_grant", "El refresh_token no sirve.");
    }
    return {
      ok: true,
      valor: await emitirPar(
        almacen,
        guardado.clienteId,
        guardado.usuarioId,
        recurso,
        ahora,
      ),
    };
  }
  return mal(
    "unsupported_grant_type",
    "Solo authorization_code y refresh_token.",
  );
}

export type QuienLlama = {
  readonly usuarioId: string;
  readonly clienteId: string;
  /** El nombre con el que se registró el cliente (para «vía Claude»). */
  readonly cliente: string;
  readonly rol: Rol;
  readonly hash: string;
};

/**
 * Valida el Bearer de un pedido al MCP: vigente, de acceso, para este recurso, y el
 * usuario se lee en cada llamada (activo y rol actual). `null` = 401.
 */
export async function autenticarBearer(
  almacen: AlmacenOauth,
  bearer: string,
  recurso: string,
  ahora: Date,
): Promise<QuienLlama | null> {
  const hash = hashDeToken(bearer);
  const token = await almacen.token(hash);
  if (
    token === null ||
    token.tipo !== "acceso" ||
    token.revocadoEn !== null ||
    token.expiraEn.getTime() <= ahora.getTime() ||
    token.resource !== recurso
  ) {
    return null;
  }
  const usuario = await almacen.usuario(token.usuarioId);
  if (usuario === null || !usuario.activo) {
    return null;
  }
  const cliente = await almacen.cliente(token.clienteId);
  await almacen.anotarUso(hash, ahora);
  return {
    usuarioId: usuario.id,
    clienteId: token.clienteId,
    cliente: cliente?.nombre ?? "",
    rol: usuario.rol,
    hash,
  };
}

/** El valor del encabezado `Authorization: Bearer <token>`, o `null`. */
export function bearerDe(encabezado: string | null): string | null {
  const m = /^Bearer ([A-Za-z0-9\-._~+/]+=*)$/i.exec(encabezado ?? "");
  return m?.[1] ?? null;
}

/** Metadatos RFC 9728 y RFC 8414. */
export function metadatosDeRecurso(urlPublica: string) {
  const base = urlPublica.replace(/\/$/, "");
  return {
    resource: recursoDe(base),
    authorization_servers: [base],
    bearer_methods_supported: ["header"],
  };
}

export function metadatosDeServidor(urlPublica: string) {
  const base = urlPublica.replace(/\/$/, "");
  return {
    issuer: base,
    authorization_endpoint: `${base}/oauth/autorizar`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/registro`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
  };
}
