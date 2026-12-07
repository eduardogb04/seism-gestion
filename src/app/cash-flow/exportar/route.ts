import { z } from "zod";
import {
  leerPeriodo,
  rangoDelPeriodo,
} from "../../../casos-uso/compartido/periodo.ts";
import { leerCashFlow } from "../../../server/bancos/cash-flow.ts";
import { excelDeCashFlow } from "../../../server/bancos/cash-flow-exporte.ts";
import { sesionActual } from "../../(auth)/sesion-de-cookie.ts";

export const dynamic = "force-dynamic";

const mes = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const consulta = z.object({ desde: mes, hasta: mes });

export async function GET(pedido: Request): Promise<Response> {
  if ((await sesionActual()) === null) {
    return new Response(null, { status: 401 });
  }

  const parametros = new URL(pedido.url).searchParams;
  const datos = consulta.safeParse({
    desde: parametros.get("desde"),
    hasta: parametros.get("hasta"),
  });
  if (!datos.success) {
    return new Response("Período inválido", { status: 400 });
  }
  const { periodo, invalido } = leerPeriodo(datos.data, datos.data);
  if (invalido) {
    return new Response("Período inválido", { status: 400 });
  }

  const bytes = excelDeCashFlow(await leerCashFlow(rangoDelPeriodo(periodo)));
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="SeisM-cash-flow-${periodo.desde}-a-${periodo.hasta}.xlsx"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
