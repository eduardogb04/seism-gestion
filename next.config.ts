/**
 * Configuración de Next.js (F0-04).
 *
 * - `output: "standalone"`: el build deja en `.next/standalone/` un
 *   `server.js` con solo lo necesario para correr. Es lo que va a copiar la
 *   imagen Docker (F0-07).
 * - `env.APP_VERSION`: la versión que devuelve `GET /api/salud`. Se resuelve
 *   acá, al compilar (`APP_VERSION` si viene definida, si no el SHA corto de
 *   git; sin ninguna, el build falla) y Next reemplaza `process.env.APP_VERSION`
 *   por su valor literal en el código compilado. Solo en `next build` y
 *   `next dev`: el servidor de producción corre lo ya compilado y no vuelve a
 *   preguntarle a git (ADR 0005).
 * - `agentRules: false`: sin esto, `next dev` detecta si lo corre un agente
 *   de IA y escribe un bloque propio (en inglés) dentro de `AGENTS.md`, y
 *   crea `CLAUDE.md` si falta. `AGENTS.md` lo escribimos nosotros; lo útil de
 *   ese bloque (leer la documentación de Next que viene en
 *   `node_modules/next/dist/docs/`) ya está dicho ahí (ADR 0005).
 *
 * - `experimental.serverActions.bodySizeLimit`: las Server Actions cortan el
 *   cuerpo en 1 MB por defecto. Un documento adjunto puede pesar hasta 100 MB
 *   (`TOPE_DE_DOCUMENTO`, F2-05): el tope de Next queda apenas arriba, para que
 *   el rechazo de un archivo de más de 100 MB lo dé el caso de uso con su mensaje
 *   (ADR 0035). Un cuerpo que pase de acá, Next lo corta con un error genérico.
 *
 * - `experimental.proxyClientMaxBodySize`: `src/proxy.ts` corre sobre todas las
 *   rutas y Next le entrega solo los primeros 10 MB del cuerpo; sin esto, el `PUT`
 *   de una subida (O4) llega cortado. Mismo tope que las Server Actions.
 *
 * - `images`: la app no usa `next/image`. `unoptimized` hace que `/_next/image`
 *   responda 404, y `maximumDiskCacheSize: 0` evita que Next cree antes
 *   `.next/cache/images` para medir el disco: la imagen Docker no tiene permiso
 *   de escritura ahí y ese error reiniciaba la app.
 *
 * - `allowedDevOrigins`: `next dev` solo deja que el navegador cargue sus recursos
 *   (el cliente de HMR, la hidratación) desde `localhost`. Abierta en
 *   `http://127.0.0.1:3000`, la página llega pero ningún componente de cliente se
 *   hidrata (el IVA de una factura no se actualiza al escribir): sin error visible.
 *   El e2e de `npm run test:e2e` ya entra por 127.0.0.1.
 *
 * El entorno (`APP_ENTORNO`...) NO se valida acá: se valida al arrancar, en
 * `src/instrumentation.ts`, para que compilar no necesite `.env`.
 */

import { execFileSync } from "node:child_process";
import type { NextConfig } from "next";
import {
  PHASE_DEVELOPMENT_SERVER,
  PHASE_PRODUCTION_BUILD,
} from "next/constants.js";
import { resolverVersion } from "./src/infraestructura/version.ts";

function leerShaGit(): string | undefined {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    // Sin git o sin `.git` (por ejemplo, dentro del build de Docker):
    // `resolverVersion` decide qué hacer.
    return undefined;
  }
}

export default function configuracion(fase: string): NextConfig {
  const config: NextConfig = {
    output: "standalone",
    agentRules: false,
    images: { unoptimized: true, maximumDiskCacheSize: 0 },
    allowedDevOrigins: ["127.0.0.1"],
    experimental: {
      serverActions: { bodySizeLimit: "101mb" },
      proxyClientMaxBodySize: "101mb",
    },
    // Ninguna pantalla se puede meter en un iframe ajeno (la de consentimiento del
    // conector de IA, sobre todo: evita que otro sitio engañe el clic en «Permitir»).
    headers: async () => [
      {
        source: "/:ruta*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ],
    // Usuarios se mudó a Configuración (R14): las rutas viejas siguen llevando.
    redirects: () =>
      Promise.resolve([
        {
          source: "/administracion/:camino*",
          destination: "/configuracion/usuarios",
          permanent: false,
        },
      ]),
  };

  if (fase === PHASE_PRODUCTION_BUILD || fase === PHASE_DEVELOPMENT_SERVER) {
    const resultado = resolverVersion(process.env.APP_VERSION, leerShaGit);
    if (!resultado.ok) {
      throw new Error(resultado.mensaje);
    }
    config.env = { APP_VERSION: resultado.version };
  }

  return config;
}
