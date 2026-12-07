/**
 * El correo real (M1): una llamada `fetch` a la API de Resend, sin
 * dependencias nuevas. La clave va solo en el encabezado `Authorization`: no
 * se escribe en logs ni en los mensajes de error.
 */

import {
  type EnvioDeCorreo,
  REMITENTE,
  RESPONDER_A,
  type ResultadoDeEnvio,
} from "../../puertos/envio-de-correo.ts";

const URL_DE_RESEND = "https://api.resend.com/emails";

export function crearCorreoResend(
  llave: string,
  llamar: typeof fetch = fetch,
): EnvioDeCorreo {
  return {
    async enviar(mail): Promise<ResultadoDeEnvio> {
      try {
        const respuesta = await llamar(URL_DE_RESEND, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${llave}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: REMITENTE,
            to: [mail.para],
            reply_to: RESPONDER_A,
            subject: mail.asunto,
            html: mail.html,
            text: mail.texto,
          }),
        });
        if (!respuesta.ok) {
          return { ok: false, error: `Resend respondió ${respuesta.status}` };
        }
        const cuerpo = (await respuesta.json().catch(() => null)) as {
          id?: unknown;
        } | null;
        return {
          ok: true,
          idProveedor: typeof cuerpo?.id === "string" ? cuerpo.id : null,
        };
      } catch {
        return { ok: false, error: "No se pudo conectar con Resend" };
      }
    },
  };
}
