/**
 * Operaciones de la subida en dos pasos (O4). Quien conecta una subida
 * recibida con las operaciones que reciben archivo es O8 (`tomarSubida`).
 */

import { z } from "zod";
import {
  nombreAdmitido,
  TOPE_DE_DOCUMENTO,
} from "../../casos-uso/documentos/documentos.ts";
import { estadoDeSubida, pedirSubida } from "../subidas.ts";
import { definirOperacion, type Operacion } from "./operacion.ts";

export const pedirSubidaDeDocumento = definirOperacion({
  nombre: "documentos.pedir_subida",
  descripcion:
    "Pide un enlace de un solo uso (vence a los 15 minutos) para subir un archivo de hasta 100 MB (PDF, Word, Excel, JPG o PNG); el archivo no viaja dentro del mensaje. Con acceso a archivos locales, mandarlo con un PUT con el archivo como cuerpo a `url`. Sin ese acceso (Claude.ai, ChatGPT), mostrarle `urlParaPersonas` a la persona para que elija el archivo en esa página. Después se consulta con documentos.estado_de_subida hasta que figure «recibida». Para el comprobante de un egreso, pedila antes de crearlo y pasá el subidaId en egresos.crear.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      nombre: z.string().max(200).refine(nombreAdmitido, {
        message: "Solo se admiten PDF, Word, Excel, JPG o PNG.",
      }),
      tamano: z.number().int().min(1).max(TOPE_DE_DOCUMENTO, {
        message: "El archivo pesa más de 100 MB.",
      }),
    })
    .strict(),
  ejecutar: (llamador, { nombre, tamano }) =>
    pedirSubida(llamador, nombre, tamano),
});

export const estadoDeSubidaDeDocumento = definirOperacion({
  nombre: "documentos.estado_de_subida",
  descripcion:
    "Dice en qué estado está una subida pedida con documentos.pedir_subida (pendiente, recibida, usada o vencida), con el nombre y el tamaño. Solo de las propias.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object({ subidaId: z.uuid() }).strict(),
  ejecutar: (llamador, { subidaId }) => estadoDeSubida(llamador, subidaId),
});

export const OPERACIONES_DE_SUBIDAS: readonly Operacion[] = [
  pedirSubidaDeDocumento,
  estadoDeSubidaDeDocumento,
];
