/**
 * El `.ics` de un recordatorio (R15): un VEVENT para importar en cualquier
 * calendario. Solo con sesión (sin ella, 401 antes de leer nada); uno que no
 * existe, está dado de baja o es de uso personal de otro es 404.
 */

import { archivoIcs } from "../../../../../casos-uso/compartido/para-pantallas.ts";
import { codigoDeError } from "../../../../../casos-uso/sesion/errores.ts";
import { armado } from "../../../../../infraestructura/arranque/armado.ts";
import { sesionActual } from "../../../../(auth)/sesion-de-cookie.ts";

export async function GET(
  _pedido: Request,
  { params }: { readonly params: Promise<{ readonly id: string }> },
): Promise<Response> {
  const sesion = await sesionActual();
  if (sesion === null) {
    return new Response(null, { status: 401 });
  }
  const { id } = await params;
  try {
    const visto = await armado().recordatorios.ver(
      { id: sesion.usuario.id, rol: sesion.usuario.rol },
      id,
    );
    const ahora = new Date().toISOString().replace(/[-:]|\.\d{3}/g, "");
    return new Response(archivoIcs(visto.paraExportar, ahora), {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="recordatorio-${visto.id.slice(0, 8)}.ics"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (codigoDeError(error) === "DOM-0009") {
      return new Response(null, { status: 404 });
    }
    throw error;
  }
}
