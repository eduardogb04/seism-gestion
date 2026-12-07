/**
 * El puerto de correo (M1): manda un mail. Dos implementaciones en
 * `src/adaptadores/correo/`: `resend` (la real) y `doble` (en memoria y en el
 * log, para desarrollo y tests). La clave del proveedor nunca sale de la
 * implementación: ni a logs ni a errores.
 */

/** Quién manda, siempre. */
export const REMITENTE = "SeisM <info@seism.com.ar>";
/** A quién le llegan las respuestas. */
export const RESPONDER_A = "info@seism.com.ar";

export type MailPorEnviar = {
  readonly para: string;
  readonly asunto: string;
  readonly html: string;
  readonly texto: string;
};

export type MailEnviado = {
  readonly de: string;
  readonly responderA: string;
} & MailPorEnviar;

export type ResultadoDeEnvio =
  | { readonly ok: true; readonly idProveedor: string | null }
  | { readonly ok: false; readonly error: string };

export type EnvioDeCorreo = {
  enviar(mail: MailPorEnviar): Promise<ResultadoDeEnvio>;
};
