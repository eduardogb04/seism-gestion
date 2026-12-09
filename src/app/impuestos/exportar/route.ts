/**
 * Los exportes de Impuestos: `?mes=AAAA-MM&que=excel|libro-iva|zip`. Solo
 * administradores: sin sesión es 401 y sin ser administrador, 403, antes de
 * leer nada (un Route Handler no puede redirigir con `redirect`).
 */

import { evaluarAccesoDeAdministrador } from "../../../casos-uso/sesion/acceso.ts";
import { excelSoloSistema } from "../../../server/impuestos/cruce-arca.ts";
import { leerImpuestosDelMes } from "../../../server/impuestos.ts";
import {
  excelDelMes,
  libroIvaDelMes,
  zipDelMes,
} from "../../../server/impuestos-exporte.ts";
import { RechazoPorCampos } from "../../../server/operaciones/operacion.ts";
import { sesionActual } from "../../(auth)/sesion-de-cookie.ts";

export const dynamic = "force-dynamic";

const XLSX =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function GET(pedido: Request): Promise<Response> {
  const acceso = evaluarAccesoDeAdministrador(await sesionActual());
  if (acceso.tipo === "sin-sesion") {
    return new Response(null, { status: 401 });
  }
  if (acceso.tipo !== "permitido") {
    return new Response(null, { status: 403 });
  }
  const parametros = new URL(pedido.url).searchParams;
  const mes = parametros.get("mes") ?? "";
  const que = parametros.get("que") ?? "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) {
    return new Response("Mes inválido", { status: 400 });
  }
  const archivo = (bytes: Buffer, tipo: string, nombre: string) =>
    new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": tipo,
        "Content-Disposition": `attachment; filename="${nombre}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  if (que === "faltantes-arca") {
    try {
      return archivo(
        await excelSoloSistema(mes),
        XLSX,
        `Comprobantes faltantes en ARCA - ${mes}.xlsx`,
      );
    } catch (error) {
      if (error instanceof RechazoPorCampos)
        return new Response("Subí el Excel de ARCA para este mes.", {
          status: 404,
        });
      throw error;
    }
  }
  const datos = await leerImpuestosDelMes(mes);
  if (que === "excel") {
    return archivo(excelDelMes(datos), XLSX, `SeisM-impuestos-${mes}.xlsx`);
  }
  if (que === "libro-iva") {
    return archivo(
      libroIvaDelMes(datos),
      "application/zip",
      `SeisM-libro-iva-${mes}.zip`,
    );
  }
  if (que === "zip") {
    return archivo(
      await zipDelMes(datos),
      "application/zip",
      `SeisM-mes-${mes}.zip`,
    );
  }
  return new Response("Exporte desconocido", { status: 400 });
}
