/**
 * Unidad de trabajo (F0-30, ADR 0024): corre un trabajo contra los
 * repositorios **en una sola transacción**. Si el trabajo lanza, no queda
 * nada escrito: ni el cambio del usuario, ni el cierre de sus sesiones, ni el
 * registro de auditoría. Es lo que hace que `revocar` sea todo o nada.
 *
 * Implementado con Prisma en `src/adaptadores/prisma/transaccion.ts`
 * (`$transaction` interactiva).
 */
import type { Auditoria } from "../auditoria.ts";
import type { Secuencias } from "../secuencias.ts";
import type { EntidadAbm, RepositorioAbm } from "./abm.ts";
import type { RepositorioAjustesFacturacion } from "./ajustes-facturacion.ts";
import type { RepositorioAmpliacionesOrdenCompra } from "./ampliaciones-de-oc.ts";
import type {
  RepositorioInspecciones,
  RepositorioServiciosCamiones,
} from "./camiones-del-cliente.ts";
import type { RepositorioCheques } from "./cheques.ts";
import type { RepositorioCobros } from "./cobros.ts";
import type { RepositorioCotizaciones } from "./cotizaciones.ts";
import type { RepositorioCuotas } from "./cuotas.ts";
import type { RepositorioDesgloseDeEgresos } from "./desglose-de-egresos.ts";
import type { RepositorioDocumentos } from "./documentos.ts";
import type { RepositorioDocumentosDeAlcance } from "./documentos-de-alcance.ts";
import type { RepositorioFacturas } from "./facturas.ts";
import type { RepositorioOrdenesCompra } from "./ordenes-de-compra.ts";
import type { RepositorioPagos } from "./pagos.ts";
import type { RepositorioHitos, RepositorioRecursos } from "./planificacion.ts";
import type { RepositorioRecordatorios } from "./recordatorios.ts";
import type { RepositorioRetenciones } from "./retenciones.ts";
import type { RepositorioServicios } from "./servicios.ts";
import type { RepositorioSesiones } from "./sesiones.ts";
import type { RepositorioSucesos } from "./sucesos.ts";
import type { RepositorioTablero } from "./tablero.ts";
import type { RepositorioUsuarios } from "./usuarios.ts";
import type { RepositorioVencimientos } from "./vencimientos.ts";

/** Los repositorios atados a la transacción en curso. */
export type RepositoriosEnTransaccion = {
  readonly usuarios: RepositorioUsuarios;
  readonly sesiones: RepositorioSesiones;
  /** Para leer el historial de una entidad (F1-05); escribir lo hace cada repositorio. */
  readonly auditoria: Auditoria;
  /** El repositorio de cualquier entidad con ABM (F1-03, ADR 0031). */
  abm<E extends EntidadAbm>(entidad: E): RepositorioAbm<E>;
  /** Los pagos de egresos (F2-09, ADR 0034). */
  readonly pagos: RepositorioPagos;
  readonly servicios: RepositorioServicios;
  /** El número de un código legible nuevo: se da en la transacción del alta (F2-04). */
  readonly secuencias: Secuencias;
  /** Los archivos adjuntos (F2-05): el registro dueño los crea en su misma transacción. */
  readonly documentos: RepositorioDocumentos;
  readonly cotizaciones: RepositorioCotizaciones;
  /** Los documentos de alcance de un servicio (F5-01). */
  readonly documentosDeAlcance: RepositorioDocumentosDeAlcance;
  readonly ordenesCompra: RepositorioOrdenesCompra;
  /** Las ampliaciones de las órdenes de compra (R1). */
  readonly ampliaciones: RepositorioAmpliacionesOrdenCompra;
  /** Los ajustes de facturación propuestos y su validación (R5). */
  readonly ajustesFacturacion: RepositorioAjustesFacturacion;
  readonly facturas: RepositorioFacturas;
  /** Los cobros de las facturas (F2-07). */
  readonly cobros: RepositorioCobros;
  readonly cheques: RepositorioCheques;
  /** Las retenciones de cada cobro, por tipo y con certificado (B1). */
  readonly retenciones: RepositorioRetenciones;
  /** El desglose fiscal de los egresos (B1). */
  readonly desgloseDeEgresos: RepositorioDesgloseDeEgresos;
  /** El registro de sucesos de un servicio (F3-01). */
  readonly sucesos: RepositorioSucesos;
  /** La cuota mensual y sus ajustes (F3-03). */
  readonly cuotas: RepositorioCuotas;
  /** Los hitos y los recursos de un servicio (F3-02). */
  readonly hitos: RepositorioHitos;
  readonly recursos: RepositorioRecursos;
  /** Los vencimientos de un trabajo terminado (F4-02). */
  readonly vencimientos: RepositorioVencimientos;
  /** Los camiones del cliente de un servicio y sus inspecciones (R11). */
  readonly serviciosCamiones: RepositorioServiciosCamiones;
  readonly inspecciones: RepositorioInspecciones;
  /** Los recordatorios y reuniones propios del calendario (R15). */
  readonly recordatorios: RepositorioRecordatorios;
  /** Las sumas del tablero: solo lectura (F2-10). */
  readonly tablero: RepositorioTablero;
};

export type Transaccional = {
  ejecutar<T>(
    trabajo: (repos: RepositoriosEnTransaccion) => Promise<T>,
  ): Promise<T>;
};
