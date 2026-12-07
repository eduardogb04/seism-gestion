/**
 * El correo de pruebas (M1): no sale nada a la red; guarda cada mail en
 * memoria (`enviados`) y deja una línea en el log (sin el cuerpo).
 */

import type { Log } from "../../infraestructura/log.ts";
import {
  type EnvioDeCorreo,
  type MailEnviado,
  REMITENTE,
  RESPONDER_A,
} from "../../puertos/envio-de-correo.ts";

export type CorreoDoble = EnvioDeCorreo & { readonly enviados: MailEnviado[] };

export function crearCorreoDoble(log?: Log): CorreoDoble {
  const enviados: MailEnviado[] = [];
  return {
    enviados,
    async enviar(mail) {
      enviados.push({ ...mail, de: REMITENTE, responderA: RESPONDER_A });
      log?.info(
        { para: mail.para, asunto: mail.asunto },
        "correo doble: mail registrado, no se mandó",
      );
      return { ok: true, idProveedor: `doble-${enviados.length}` };
    },
  };
}
