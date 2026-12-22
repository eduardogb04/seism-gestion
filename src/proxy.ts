/**
 * El candado global (R14): ningún pedido pasa sin la cookie de sesión, salvo
 * lo que tiene que ser público para poder entrar. Es la primera barrera, no la
 * única: la cookie puede ser vieja o inventada, así que **cada página, ruta y
 * acción valida la sesión contra la base** (`sesionExigida`, `conActorDeSesion`,
 * `accesoDeAdministrador`). Acá solo se corta lo que ni siquiera trae cookie.
 *
 * Una cookie que no tiene la forma de un token cuenta como que no hay cookie.
 *
 * Sin cookie: las páginas redirigen a `/ingresar`; `/api/*` y las acciones de
 * servidor responden 401 y no devuelven nada.
 *
 * Públicas: `/ingresar` (y todo lo de adentro: iniciar, callback, error,
 * prueba), `/salir`, `/api/salud` (el latido del deploy, sin datos), el
 * conector de IA (`/.well-known/*`, `/oauth/registro`, `/oauth/token`, `/api/mcp`:
 * se autentican solos con OAuth; `/oauth/autorizar` NO es pública),
 * `/api/subidas/<id>` (se autentica con el token del enlace, O4),
 * `/calendario/suscripcion/<token>` (el feed iCal, O6), los
 * `/api/exportaciones/<id>` (ídem, un solo uso, O7), los
 * íconos y el logo de la pantalla de entrada. `_next/*` queda afuera del
 * `matcher`: son los archivos de la app, sin datos.
 *
 * **Tamaño del cuerpo.** Cuando el proxy corre, Next junta en memoria el
 * cuerpo (hasta `proxyClientMaxBodySize`) sin importar lo que el proxy
 * responda. Por eso `/oauth/token`, `/oauth/registro`, `/api/mcp` y
 * `/api/subidas/<id>`, que son públicas y se cuidan solas, quedan fuera del
 * `matcher`: la ruta recibe el cuerpo como flujo y corta en su tope. Para el
 * resto, acá se rechaza por `Content-Length` (413) antes de que la página o la
 * acción lo lean: solo un POST con cookie de sesión (una Server Action) puede
 * traer un archivo.
 */

import { type NextRequest, NextResponse } from "next/server.js";
import { nombreCookieSesion, tieneFormaDeToken } from "./app/(auth)/cookies.ts";
import {
  largoDeclarado,
  TOPE_DE_CUERPO_CHICO,
  TOPE_DE_CUERPO_CON_ARCHIVO,
} from "./server/topes-de-cuerpo.ts";

const PUBLICAS_EXACTAS: ReadonlySet<string> = new Set([
  "/ingresar",
  "/salir",
  "/api/salud",
  "/icon.png",
  "/apple-icon.png",
  "/favicon.ico",
]);

const LOGO = /^\/logo-seism[\w-]*\.png$/;

function esPublica(ruta: string): boolean {
  return (
    PUBLICAS_EXACTAS.has(ruta) ||
    ruta.startsWith("/ingresar/") ||
    ruta.startsWith("/.well-known/") ||
    ruta.startsWith("/calendario/suscripcion/") ||
    ruta.startsWith("/api/exportaciones/") ||
    LOGO.test(ruta)
  );
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  const publica = esPublica(pathname);
  const cookie = request.cookies.get(
    nombreCookieSesion(
      process.env.APP_ENTORNO === "local" ? "local" : "servidor",
    ),
  )?.value;
  const conSesion = cookie !== undefined && tieneFormaDeToken(cookie);
  const tope =
    !publica && conSesion && request.method === "POST"
      ? TOPE_DE_CUERPO_CON_ARCHIVO
      : TOPE_DE_CUERPO_CHICO;
  if ((largoDeclarado(request.headers) ?? 0) > tope) {
    return NextResponse.json(
      { error: "El cuerpo es demasiado grande." },
      { status: 413 },
    );
  }
  if (publica || conSesion) {
    return NextResponse.next();
  }
  if (pathname.startsWith("/api/") || request.headers.has("next-action")) {
    return NextResponse.json({ error: "AUT-0002" }, { status: 401 });
  }
  // La pantalla de consentimiento del conector de IA (O5) vuelve a sí misma después del login.
  if (pathname === "/oauth/autorizar" && request.method === "GET") {
    const destino = new URL("/ingresar/iniciar", request.url);
    destino.searchParams.set("volver", `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(destino, 307);
  }
  return NextResponse.redirect(
    new URL("/ingresar", request.url),
    request.method === "GET" || request.method === "HEAD" ? 307 : 303,
  );
}

export const config = {
  // Las exclusiones son por ruta exacta: cualquier otra cosa pasa por el proxy.
  matcher: [
    "/((?!_next/|(?:oauth/token|oauth/registro|api/mcp|api/subidas/[^/]+)/?$).*)",
  ],
};
