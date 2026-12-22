/** La dirección pública de la app: `APP_URL_PUBLICA`, o el origen del pedido si no está. */
export function urlPublica(request?: Request): string {
  const configurada = process.env.APP_URL_PUBLICA;
  if (configurada !== undefined && configurada !== "") {
    return configurada.replace(/\/+$/, "");
  }
  return request === undefined
    ? "http://localhost:3000"
    : new URL(request.url).origin;
}
