import { excelDeProyeccion } from "../../../server/proyeccion/exporte.ts";
import {
  leerProyeccion,
  MONEDA_DE_PROYECCION,
} from "../../../server/proyeccion/lectura.ts";
import { sesionActual } from "../../(auth)/sesion-de-cookie.ts";

export async function GET(pedido: Request): Promise<Response> {
  if ((await sesionActual()) === null)
    return new Response(null, { status: 401 });
  const parametros = new URL(pedido.url).searchParams;
  const moneda = MONEDA_DE_PROYECCION.safeParse(
    parametros.get("moneda") ?? undefined,
  );
  if (!moneda.success) return new Response("Moneda inválida", { status: 400 });

  const datos = await leerProyeccion(moneda.data);
  return new Response(new Uint8Array(excelDeProyeccion(datos)), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="SeisM-proyeccion-${datos.moneda}-${datos.desde}.xlsx"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
