import { createHash } from "node:crypto";
import { z } from "zod";
import type { ArchivoSubido } from "../../casos-uso/documentos/documentos.ts";
import {
  adivinarMapeo,
  huellaDe,
  leerCsv,
  leerExtracto,
  type Mapeo,
  posiblesRepetidas,
} from "../../dominio/bancos/extracto.ts";
import type { Actor } from "../../dominio/compartido/actor.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import {
  leerXlsx,
  MAX_COLUMNAS_EXTRACTO,
  MAX_FILAS_EXTRACTO,
} from "../formatos/lector-xlsx.ts";
import { rechazoDeMensaje } from "../operaciones/ayudas.ts";
import {
  actualizado,
  aDia,
  aFecha,
  auditar,
  bloquearCuentas,
  creado,
  cuentaBancaria,
} from "./comun.ts";

const columna = z
  .number()
  .int()
  .min(0)
  .max(MAX_COLUMNAS_EXTRACTO - 1);
export const ESQUEMA_MAPEO = z
  .object({
    saltar: z
      .number()
      .int()
      .min(0)
      .max(MAX_FILAS_EXTRACTO - 1),
    decimal: z.enum([",", "."]),
    fecha: columna,
    descripcion: columna,
    importe: columna.nullable(),
    debito: columna.nullable(),
    credito: columna.nullable(),
    saldo: columna.nullable(),
    referencia: columna.nullable(),
  })
  .strict();

function abrir(archivo: ArchivoSubido, decimal: Mapeo["decimal"]) {
  if (archivo.bytes.length === 0 || archivo.bytes.length > 10 * 1024 * 1024)
    throw rechazoDeMensaje("Elegí un archivo de hasta 10 MB.");
  const extension = archivo.nombre.split(".").at(-1)?.toLowerCase();
  if (extension !== "csv" && extension !== "xlsx")
    throw rechazoDeMensaje(
      "Guardá el extracto como CSV o .xlsx. El formato .xls antiguo no se admite.",
    );
  let filas: string[][] | null;
  if (extension === "xlsx") {
    filas = leerXlsx(archivo.bytes, decimal);
  } else {
    let texto: string;
    try {
      texto = new TextDecoder("utf-8", { fatal: true }).decode(archivo.bytes);
    } catch {
      texto = new TextDecoder("windows-1252").decode(archivo.bytes);
    }
    filas = leerCsv(texto);
  }
  if (
    filas === null ||
    !filas.length ||
    filas.length > MAX_FILAS_EXTRACTO ||
    filas.some((f) => f.length > MAX_COLUMNAS_EXTRACTO)
  ) {
    throw rechazoDeMensaje(
      "No pudimos leer el extracto. Revisá el formato, hasta 20.000 filas y 200 columnas.",
    );
  }
  return filas;
}

function revisarMapeo(mapeo: Mapeo) {
  if (
    mapeo.importe === null &&
    mapeo.debito === null &&
    mapeo.credito === null
  ) {
    throw rechazoDeMensaje(
      "Elegí una columna de importe o las columnas de débito y crédito.",
    );
  }
  if (
    mapeo.importe !== null &&
    (mapeo.debito !== null || mapeo.credito !== null)
  ) {
    throw rechazoDeMensaje("Elegí importe con signo o débito y crédito.");
  }
  const elegidas = [
    mapeo.fecha,
    mapeo.descripcion,
    mapeo.importe,
    mapeo.debito,
    mapeo.credito,
    mapeo.saldo,
    mapeo.referencia,
  ].filter((n) => n !== null);
  if (new Set(elegidas).size !== elegidas.length)
    throw rechazoDeMensaje("Usá una columna distinta para cada campo.");
}

export async function vistaPrevia(
  cuentaId: string,
  archivo: ArchivoSubido,
  elegir?: Mapeo,
) {
  const cuenta = await cuentaBancaria(armado().prisma, cuentaId);
  const guardado = ESQUEMA_MAPEO.safeParse(cuenta.mapeoExtracto);
  const preferido = elegir ?? (guardado.success ? guardado.data : null);
  const decimal =
    preferido?.decimal ??
    (archivo.nombre.toLowerCase().endsWith(".xlsx") ? "." : ",");
  const filas = abrir(archivo, decimal);
  const mapeo = preferido ?? adivinarMapeo(filas, decimal);
  const ancho = Math.max(2, ...filas.map((f) => f.length));
  return {
    mapeo,
    columnas: Array.from({ length: ancho }, (_, i) =>
      (filas[mapeo.saltar]?.[i] ?? "").slice(0, 80),
    ),
    filas: filas
      .slice(mapeo.saltar + 1, mapeo.saltar + 11)
      .map((fila) => fila.map((v) => v.slice(0, 160))),
  };
}

export async function importarExtracto(
  actor: Actor,
  cuentaId: string,
  archivo: ArchivoSubido,
  mapeo: Mapeo,
  completo: boolean,
) {
  revisarMapeo(mapeo);
  const { lineas, errores, saltadas } = leerExtracto(
    abrir(archivo, mapeo.decimal),
    mapeo,
  );
  if (errores.length > 0) {
    throw rechazoDeMensaje(
      `Revisá el importe, saldo o descripción de la fila ${errores[0]}. Hay ${errores.length} filas con errores.`,
    );
  }
  if (lineas.length === 0)
    throw rechazoDeMensaje(
      `El archivo no tiene movimientos válidos. Filas salteadas: ${saltadas}.`,
    );
  return armado().prisma.$transaction(
    async (tx) => {
      await bloquearCuentas(tx, [cuentaId]);
      const cuenta = await cuentaBancaria(tx, cuentaId);
      const anteriores = await tx.extractoLinea.findMany({
        where: { cuentaId, eliminadoEn: null, moneda: cuenta.moneda },
        select: {
          fecha: true,
          importeCentavos: true,
          descripcion: true,
          referencia: true,
        },
      });
      const repetidas = posiblesRepetidas(
        lineas,
        anteriores.map((a) => ({
          ...a,
          fecha: aDia(a.fecha),
          centavos: a.importeCentavos,
        })),
      );
      const autoria = creado(actor);
      const lote = await tx.loteExtracto.create({
        data: { cuentaId, completo, ...autoria },
      });
      // Por tandas para respetar el límite de parámetros de PostgreSQL.
      for (let inicio = 0; inicio < lineas.length; inicio += 1000) {
        await tx.extractoLinea.createMany({
          data: lineas.slice(inicio, inicio + 1000).map((l, i) => ({
            ...autoria,
            loteId: lote.id,
            cuentaId,
            moneda: cuenta.moneda,
            fila: l.fila,
            fecha: aFecha(l.fecha),
            descripcion: l.descripcion,
            importeCentavos: l.centavos,
            saldoCentavos: l.saldo,
            referencia: l.referencia,
            huella: createHash("sha256").update(huellaDe(l)).digest("hex"),
            estado: repetidas[inicio + i] ? "posible_repetida" : "pendiente",
          })),
        });
      }
      await tx.cuenta.update({
        where: { id: cuentaId },
        data: { mapeoExtracto: mapeo, ...actualizado(actor, autoria.creadoEn) },
      });
      const posibles = repetidas.filter(Boolean).length;
      const resumen = { nuevas: lineas.length - posibles, posibles, saltadas };
      await auditar(
        tx,
        actor,
        "LoteExtracto",
        lote.id,
        "crear",
        autoria.creadoEn,
        {
          despues: { cuentaId, completo, mapeo, ...resumen },
        },
      );
      return resumen;
    },
    { timeout: 30_000 },
  );
}
