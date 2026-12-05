"use server";

/**
 * Desconectar una IA (O5). Cada persona corta las suyas; los administradores
 * cortan las de cualquiera. El permiso se decide acá con la sesión, no con lo
 * que mande el formulario. Los tokens quedan revocados y dejan de valer ya.
 */

import { almacenPrisma } from "../../../server/mcp/almacen.ts";
import { volverEnElLugar } from "../../_ui/volver-en-el-lugar.ts";
import { sesionExigida } from "../../(auth)/sesion-actual.ts";

const RUTA = "/configuracion/conexiones-ia";
const ES_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function desconectarIa(
  usuarioId: string,
  clienteId: string,
): Promise<void> {
  const { usuario } = await sesionExigida();
  const esPropia = String(usuario.id) === usuarioId;
  if (
    (!esPropia && usuario.rol !== "administrador") ||
    !ES_UUID.test(clienteId)
  ) {
    await volverEnElLugar(RUTA);
    return;
  }
  await almacenPrisma().revocarDe(usuarioId, clienteId, new Date());
  await volverEnElLugar(RUTA);
}
