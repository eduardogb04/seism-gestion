/**
 * A dónde vuelve el login (O5): solo a la pantalla de consentimiento del
 * conector. Cualquier otra cosa (otro sitio, otra ruta, caracteres raros) se ignora.
 */

export const COOKIE_VOLVER = "seism_volver";
const PREFIJO = "/oauth/autorizar?";

export function volverValido(valor: string | null | undefined): string | null {
  if (
    valor === null ||
    valor === undefined ||
    !valor.startsWith(PREFIJO) ||
    valor.length > 2000 ||
    [...valor].some(
      (c) => c === "\\" || c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127,
    )
  ) {
    return null;
  }
  return valor;
}
