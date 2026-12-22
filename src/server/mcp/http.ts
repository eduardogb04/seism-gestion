/** Respuestas de los endpoints de OAuth: JSON sin caché y con CORS abierto (son públicos y se autentican solos). */

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
} as const;

export function json(cuerpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...CORS,
    },
  });
}

export function opciones(): Response {
  return new Response(null, { status: 204, headers: CORS });
}

export function errorOauth(
  error: string,
  descripcion: string,
  status = 400,
): Response {
  return json({ error, error_description: descripcion }, status);
}

export function cuerpoDemasiadoGrande(): Response {
  return errorOauth("invalid_request", "El cuerpo es demasiado grande.", 413);
}
