/**
 * `Transaccional` con Prisma (F0-30, ADR 0024): cada `ejecutar` es una
 * `$transaction` interactiva, y los repositorios que recibe el trabajo están
 * atados a ella. Si el trabajo lanza, Prisma hace `ROLLBACK` y el error sigue
 * de largo hacia quien llamó.
 */

import type {
  RepositoriosEnTransaccion,
  Transaccional,
} from "../../puertos/repositorios/transaccion.ts";
import { repositorioAbmPrisma } from "./abm/tablas.ts";
import { crearRepositorioAjustesFacturacionPrisma } from "./ajustes-facturacion.ts";
import { crearRepositorioAmpliacionesOrdenCompraPrisma } from "./ampliaciones-de-oc.ts";
import { crearAuditoriaPrisma } from "./auditoria.ts";
import {
  crearRepositorioInspeccionesPrisma,
  crearRepositorioServiciosCamionesPrisma,
} from "./camiones-del-cliente.ts";
import { crearRepositorioChequesPrisma } from "./cheques.ts";
import { crearRepositorioCobrosPrisma } from "./cobros.ts";
import { crearRepositorioCotizacionesPrisma } from "./cotizaciones.ts";
import { crearRepositorioCuotasPrisma } from "./cuotas.ts";
import { crearRepositorioDesgloseDeEgresosPrisma } from "./desglose-de-egresos.ts";
import { crearRepositorioDocumentosPrisma } from "./documentos.ts";
import { crearRepositorioDocumentosDeAlcancePrisma } from "./documentos-de-alcance.ts";
import { crearRepositorioFacturasPrisma } from "./facturas.ts";
import type { Prisma, PrismaClient } from "./generado/client.ts";
import { crearRepositorioOrdenesCompraPrisma } from "./ordenes-de-compra.ts";
import { crearRepositorioPagosPrisma } from "./pagos.ts";
import {
  crearRepositorioHitosPrisma,
  crearRepositorioRecursosPrisma,
} from "./planificacion.ts";
import { crearRepositorioRecordatoriosPrisma } from "./recordatorios.ts";
import { crearRepositorioRetencionesPrisma } from "./retenciones.ts";
import { crearSecuenciasPrisma } from "./secuencias.ts";
import { crearRepositorioServiciosPrisma } from "./servicios.ts";
import { crearRepositorioSesionesPrisma } from "./sesiones.ts";
import { crearRepositorioSucesosPrisma } from "./sucesos.ts";
import { crearRepositorioTableroPrisma } from "./tablero.ts";
import { crearRepositorioUsuariosPrisma } from "./usuarios.ts";
import { crearRepositorioVencimientosPrisma } from "./vencimientos.ts";

/** Los repositorios comparten la transacción del registro que los usa. */
export function repositoriosPrisma(
  tx: Prisma.TransactionClient,
): RepositoriosEnTransaccion {
  return {
    usuarios: crearRepositorioUsuariosPrisma(tx),
    sesiones: crearRepositorioSesionesPrisma(tx),
    auditoria: crearAuditoriaPrisma(tx),
    abm: (entidad) => repositorioAbmPrisma(tx, entidad),
    pagos: crearRepositorioPagosPrisma(tx),
    servicios: crearRepositorioServiciosPrisma(tx),
    secuencias: crearSecuenciasPrisma(tx),
    documentos: crearRepositorioDocumentosPrisma(tx),
    cotizaciones: crearRepositorioCotizacionesPrisma(tx),
    documentosDeAlcance: crearRepositorioDocumentosDeAlcancePrisma(tx),
    ordenesCompra: crearRepositorioOrdenesCompraPrisma(tx),
    ampliaciones: crearRepositorioAmpliacionesOrdenCompraPrisma(tx),
    ajustesFacturacion: crearRepositorioAjustesFacturacionPrisma(tx),
    facturas: crearRepositorioFacturasPrisma(tx),
    cobros: crearRepositorioCobrosPrisma(tx),
    cheques: crearRepositorioChequesPrisma(tx),
    retenciones: crearRepositorioRetencionesPrisma(tx),
    desgloseDeEgresos: crearRepositorioDesgloseDeEgresosPrisma(tx),
    sucesos: crearRepositorioSucesosPrisma(tx),
    cuotas: crearRepositorioCuotasPrisma(tx),
    hitos: crearRepositorioHitosPrisma(tx),
    recursos: crearRepositorioRecursosPrisma(tx),
    vencimientos: crearRepositorioVencimientosPrisma(tx),
    serviciosCamiones: crearRepositorioServiciosCamionesPrisma(tx),
    inspecciones: crearRepositorioInspeccionesPrisma(tx),
    recordatorios: crearRepositorioRecordatoriosPrisma(tx),
    tablero: crearRepositorioTableroPrisma(tx),
  };
}

/** Un `Transaccional` sobre `prisma`. */
export function crearTransaccionalPrisma(prisma: PrismaClient): Transaccional {
  return {
    ejecutar: (trabajo) =>
      prisma.$transaction((tx) => trabajo(repositoriosPrisma(tx))),
  };
}
