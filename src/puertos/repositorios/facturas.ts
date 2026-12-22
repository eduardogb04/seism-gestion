/**
 * El repositorio de facturas de un servicio (F2-06, ADR 0036). La fila se lee y
 * se escribe como la de cualquier ABM (con su auditoría). Guarda el importe
 * **sin IVA** y la alícuota: el IVA y el total no se guardan, se calculan con
 * `src/dominio/servicios/factura.ts`.
 *
 * Implementado con Prisma en `src/adaptadores/prisma/facturas.ts`.
 */

import type {
  CambioDeDocumento,
  Importe,
  Moneda,
} from "../../dominio/compartido/importe.ts";
import type { TipoDeComprobante } from "../../dominio/servicios/comprobante.ts";
import type { AlicuotaIva } from "../../dominio/servicios/factura.ts";
import type { RegistroDe, RepositorioDe } from "./abm.ts";

export type DatosFactura = {
  readonly servicioId: string;
  readonly ordenCompraId: string | null;
  readonly numero: string;
  /** Un día, `aaaa-mm-dd`. */
  readonly fecha: string;
  /** Un día, `aaaa-mm-dd`. */
  readonly vencimiento: string;
  /** Sin IVA. */
  readonly importe: Importe<Moneda>;
  /** Pesos por dólar de su fecha (F3-04): solo si el importe es en dólares; las ya cargadas no lo tienen. */
  readonly cambio: CambioDeDocumento | null;
  readonly alicuota: AlicuotaIva;
  /** El mes que factura, como su día 1 (`aaaa-mm-01`): solo en modalidad mensual (F3-03). */
  readonly periodo: string | null;
  readonly documentoId: string | null;
  /** Factura, nota de débito o nota de crédito (F6-03, ADR 0050): el importe es positivo en todas. */
  readonly tipo: TipoDeComprobante;
  /** Una factura por un servicio extra: no consume la orden de compra. */
  readonly adicional: boolean;
  /** Un anticipo (R1): factura sin período, en cualquier modalidad; descuenta de la orden vigente. */
  readonly anticipo: boolean;
  /** El comprobante al que corresponde la nota: obligatorio en la de crédito. */
  readonly comprobanteAsociadoId: string | null;
  /** Con el que se anuló una nota o una adicional. */
  readonly motivoAnulacion: string | null;
  /** Datos fiscales (B1): nulos en lo ya cargado y en los comprobantes internos. `A`, `B` o `E`. */
  readonly letra: string | null;
  readonly puntoVenta: number | null;
  readonly numeroComprobante: number | null;
  readonly cae: string | null;
  /** Un día, `aaaa-mm-dd`. */
  readonly caeVencimiento: string | null;
  /** La condición de IVA del cliente al emitir. */
  readonly condicionIvaCliente: string | null;
};

export type Factura = RegistroDe<DatosFactura>;

/** Una factura con lo del servicio que la pantalla *Por cobrar* muestra. */
type FacturaConServicio = {
  readonly factura: Factura;
  readonly servicioCodigo: string;
  /** La razón social del cliente del servicio. */
  readonly cliente: string;
  readonly clienteId: string;
  readonly responsableId: string;
};

export type RepositorioFacturas = Pick<
  RepositorioDe<DatosFactura>,
  "buscarPorId" | "crear" | "actualizar"
> & {
  /** Las no anuladas de un servicio, de la más nueva a la más vieja. */
  listarDe(servicioId: string): Promise<readonly Factura[]>;
  /** Las no anuladas de todos los servicios (o solo los de un cliente), por vencimiento y número. */
  vigentesConServicio(
    clienteId?: string,
  ): Promise<readonly FacturaConServicio[]>;
  /** Si hay un comprobante vigente de ese tipo con ese número (sin distinguir mayúsculas), de cualquier servicio. */
  existeNumero(numero: string, tipo: TipoDeComprobante): Promise<boolean>;
  /** Si hay un comprobante vigente de ese tipo con esa letra, punto de venta y número (B1). */
  existeComprobante(
    tipo: TipoDeComprobante,
    letra: string,
    puntoVenta: number,
    numero: number,
  ): Promise<boolean>;
  /** El punto de venta de la última factura cargada con uno: se propone en la siguiente. */
  ultimoPuntoDeVenta(): Promise<number | null>;
};
