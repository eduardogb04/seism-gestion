/**
 * `RepositorioSesiones` con Prisma (F0-30, ADR 0024). El `id` de cada sesión
 * es el token: 32 bytes (256 bits) de `randomBytes` de `node:crypto`, en
 * base64url sin relleno (43 caracteres). Nunca `Math.random` ni un UUID (que
 * tiene 122 bits aleatorios y una forma reconocible).
 *
 * Seguridad (R14): la cookie lleva el token y la tabla guarda `sha256(token)`
 * (`hashDeToken`): se hashea al abrir, al validar, al anotar el uso y al
 * cerrar. Un volcado de la base no sirve para entrar.
 *
 * `cerrar` y `cerrarTodasDe` quitan las filas: una sesión es una credencial, no un dato
 * de negocio (ver el puerto y el ADR 0024).
 */

import { createHash, randomBytes } from "node:crypto";
import { identificadorDesde } from "../../dominio/compartido/identificador.ts";
import type {
  RepositorioSesiones,
  Sesion,
} from "../../puertos/repositorios/sesiones.ts";
import { aFechaHora, aInstante } from "./conversiones.ts";
import type { Sesion as FilaSesion, Prisma } from "./generado/client.ts";

/** 256 bits. */
const BYTES_DEL_TOKEN = 32;

/** Lo que la base guarda de un token: su SHA-256 en base64url (R14). */
export function hashDeToken(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}

function desdeFila(fila: FilaSesion, token: string): Sesion {
  return {
    id: token,
    usuarioId: identificadorDesde<"Usuario">(fila.usuarioId),
    creadaEn: aFechaHora(fila.creadaEn),
    expiraEn: aFechaHora(fila.expiraEn),
    ultimoUso: aFechaHora(fila.ultimoUso),
    agente: fila.agente,
  };
}

/** Un `RepositorioSesiones` sobre `cliente` (o sobre la transacción que lo contiene). */
export function crearRepositorioSesionesPrisma(
  cliente: Prisma.TransactionClient,
): RepositorioSesiones {
  return {
    async abrir(datos) {
      const token = randomBytes(BYTES_DEL_TOKEN).toString("base64url");
      const fila = await cliente.sesion.create({
        data: {
          id: hashDeToken(token),
          usuarioId: datos.usuarioId,
          creadaEn: aInstante(datos.creadaEn),
          expiraEn: aInstante(datos.expiraEn),
          ultimoUso: aInstante(datos.creadaEn),
          agente: datos.agente,
        },
      });
      // Sin auditoría ni actor: es un dato de lectura para la pantalla de usuarios, no de negocio.
      await cliente.usuario.update({
        where: { id: datos.usuarioId },
        data: { ultimoIngreso: aInstante(datos.creadaEn) },
      });
      return desdeFila(fila, token);
    },

    async buscarPorId(id) {
      const fila = await cliente.sesion.findUnique({
        where: { id: hashDeToken(id) },
      });
      return fila === null ? null : desdeFila(fila, id);
    },

    async registrarUso(id, ultimoUso) {
      await cliente.sesion.updateMany({
        where: { id: hashDeToken(id) },
        data: { ultimoUso: aInstante(ultimoUso) },
      });
    },

    async cerrar(id) {
      await cliente.sesion.deleteMany({ where: { id: hashDeToken(id) } });
    },

    async cerrarTodasDe(usuarioId) {
      const { count } = await cliente.sesion.deleteMany({
        where: { usuarioId },
      });
      return count;
    },
  };
}
