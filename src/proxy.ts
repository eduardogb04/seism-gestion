/**
 * El candado global (R14): ningún pedido pasa sin la cookie de sesión, salvo
 * lo que tiene que ser público para poder entrar. Es la primera barrera, no la
 * única: la cookie puede ser vieja o inventada, así que **cada página, ruta y
 * acción valida la sesión contra la base** (`sesionExigida`, `conActorDeSesion`,
 * `accesoDeAdministrador`). Acá solo se corta lo que ni siquiera trae cookie.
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
 */

import { type NextRequest, NextResponse } from "next/server.js";
import { nombreCookieSesion } from "./app/(auth)/cookies.ts";

const PUBLICAS_EXACTAS: ReadonlySet<string> = new Set([
  "/ingresar",
  "/salir",
  "/api/salud",
  "/api/mcp",
  "/oauth/registro",
  "/oauth/token",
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
    ruta.startsWith("/api/subidas/") ||
    ruta.startsWith("/calendario/suscripcion/") ||
    ruta.startsWith("/api/exportaciones/") ||
    LOGO.test(ruta)
  );
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  if (esPublica(pathname)) {
    return NextResponse.next();
  }
  const cookie = request.cookies.get(
    nombreCookieSesion(
      process.env.APP_ENTORNO === "local" ? "local" : "servidor",
    ),
  )?.value;
  if (cookie !== undefined && cookie !== "") {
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
  matcher: ["/((?!_next/).*)"],
};
