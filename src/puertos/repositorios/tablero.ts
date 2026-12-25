/**
 * Las consultas de agregación del tablero (F2-10, ADR 0038): todas de lectura,
 * y las sumas las hace la base. Cada monto vuelve en su moneda, sin convertir
 * ni mezclar.
 *
 * Implementado con Prisma en `src/adaptadores/prisma/tablero.ts`.
 */

import type {
  Importe,
  Moneda,
  ValorTipoDeCambio,
} from "../../dominio/compartido/importe.ts";
import type { TipoDeComprobante } from "../../dominio/servicios/comprobante.ts";
import type { AlicuotaIva } from "../../dominio/servicios/factura.ts";
import type { MontoParaConvertir } from "../../dominio/tablero/conversion.ts";

/** Un tramo de días: `desde` incluido, `hasta` excluido, ambos `aaaa-mm-dd`. */
export type Rango = {
  readonly desde: string;
  readonly hasta: string;
};

export type ClaseDeCentro =
  | "proyecto"
  | "gestion_administrativa"
  | "fuera_de_rentabilidad";

/** Las facturas vigentes de una misma moneda, alícuota e importe sin IVA (con signo: la nota de crédito resta, F6-03). */
export type FacturasIguales = {
  /** El importe sin IVA de cada una. */
  readonly importe: Importe<Moneda>;
  readonly alicuota: AlicuotaIva;
  readonly cantidad: number;
  /** La suma de esos importes: la hace la base. */
  readonly suma: Importe<Moneda>;
};

export type EgresosDeUnCentro = {
  readonly centroId: string;
  readonly centro: string;
  readonly clase: ClaseDeCentro;
  readonly total: Importe<Moneda>;
  /** La parte de `total` pagada desde cuentas de los socios. */
  readonly deSocios: Importe<Moneda>;
};

export type FacturaDeLaLista = {
  readonly id: string;
  readonly servicioId: string;
  readonly servicio: string;
  readonly numero: string;
  /** `aaaa-mm-dd`. */
  readonly fecha: string;
  /** Sin IVA, con signo: la nota de crédito es negativa (F6-03). */
  readonly importe: Importe<Moneda>;
  readonly alicuota: AlicuotaIva;
  readonly tipo: TipoDeComprobante;
  readonly adicional: boolean;
  /** El documento que respalda la factura, si se subió uno. */
  readonly documentoId: string | null;
};

export type CobroDeLaLista = {
  readonly servicioId: string;
  readonly factura: string;
  /** `aaaa-mm-dd`. */
  readonly fecha: string;
  readonly importe: Importe<Moneda>;
  readonly retencion: Importe<Moneda> | null;
};

export type PagoDeLaLista = {
  readonly egresoId: string;
  readonly concepto: string;
  /** `aaaa-mm-dd`. */
  readonly fecha: string;
  readonly importe: Importe<Moneda>;
};

/** Los documentos de un mes (`AAAA-MM`) con el mismo importe y tipo de cambio. */
export type MontoDeUnMes = MontoParaConvertir & { readonly mes: string };

export type EgresoDeUnMes = MontoDeUnMes & {
  readonly clase: ClaseDeCentro;
  /** La parte de cada `importe` pagada desde cuentas de los socios. */
  readonly deSocios: Importe<Moneda>;
};

export type MontoDeUnServicio = MontoParaConvertir & {
  readonly servicioId: string;
  readonly codigo: string;
};

/** Una factura o un egreso vigente al que le falta el tipo de cambio para mirarlo en otra moneda. */
export type DocumentoSinCambio = {
  readonly tipo: "factura" | "egreso";
  readonly id: string;
  /** Solo la factura: a dónde lleva su fila. */
  readonly servicioId: string | null;
  /** El número de la factura; del egreso, su comprobante o, si no tiene, su concepto. */
  readonly numero: string;
  /** `aaaa-mm-dd`. */
  readonly fecha: string;
  readonly importe: Importe<Moneda>;
};

export type CambioDeUnDocumento = {
  readonly id: string;
  readonly cambio: ValorTipoDeCambio | null;
};

/**
 * Los tipos de cambio son pesos por dólar. El de un documento en dólares es el
 * suyo; el de uno en pesos, el más reciente cargado en un documento en dólares
 * (orden de compra, factura, egreso, cobro o pago) con fecha igual o anterior
 * a la suya; `null` si no hay (F3-08, ADR 0042).
 */
export type RepositorioTablero = {
  /** Las facturas vigentes con fecha en el rango, agrupadas. */
  facturasDelRango(rango: Rango): Promise<readonly FacturasIguales[]>;
  /** Cobros vigentes con fecha en el rango: importe más retención, un total por moneda. */
  cobradoEnElRango(rango: Rango): Promise<readonly Importe<Moneda>[]>;
  /** Pagos vigentes con fecha en el rango, un total por moneda. */
  pagadoEnElRango(rango: Rango): Promise<readonly Importe<Moneda>[]>;
  /** Egresos vigentes con fecha en el rango, un total por moneda y centro de costo. */
  egresosPorCentro(rango: Rango): Promise<readonly EgresosDeUnCentro[]>;
  /** Las facturas que suma `facturasDelRango`, de esa moneda, por fecha y número. */
  facturasDeLaLista(
    rango: Rango,
    moneda: Moneda,
  ): Promise<readonly FacturaDeLaLista[]>;
  /** Los cobros que suma `cobradoEnElRango`, de esa moneda, por fecha. */
  cobrosDeLaLista(
    rango: Rango,
    moneda: Moneda,
  ): Promise<readonly CobroDeLaLista[]>;
  /** Los pagos que suma `pagadoEnElRango`, de esa moneda, por fecha. */
  pagosDeLaLista(
    rango: Rango,
    moneda: Moneda,
  ): Promise<readonly PagoDeLaLista[]>;
  /** Las facturas vigentes con fecha en el rango, por mes, importe sin IVA (con signo) y tipo de cambio. */
  facturadoPorMes(rango: Rango): Promise<readonly MontoDeUnMes[]>;
  /** Los egresos vigentes con fecha en el rango, por mes, clase de centro, importe y tipo de cambio. */
  egresosPorMes(rango: Rango): Promise<readonly EgresoDeUnMes[]>;
  /** Los cobros que suma `cobradoEnElRango` (con retención), con el tipo de cambio de la factura que cancelan. */
  cobradoConCambio(rango: Rango): Promise<readonly MontoParaConvertir[]>;
  /** Los pagos que suma `pagadoEnElRango`, con el tipo de cambio del egreso que cancelan. */
  pagadoConCambio(rango: Rango): Promise<readonly MontoParaConvertir[]>;
  /** Facturas (con signo) y egresos de proyecto de siempre, documento por documento. */
  rentabilidadConCambio(): Promise<{
    readonly facturado: readonly MontoDeUnServicio[];
    readonly egresos: readonly MontoDeUnServicio[];
  }>;
  /** El tipo de cambio de cada factura o egreso pedido (por `id`). */
  cambiosDe(ids: readonly string[]): Promise<readonly CambioDeUnDocumento[]>;
  /** Las facturas y egresos vigentes en otra moneda que `moneda` y sin tipo de cambio para ella, por fecha. */
  documentosSinCambio(moneda: Moneda): Promise<readonly DocumentoSinCambio[]>;
};
