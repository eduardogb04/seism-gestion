/**
 * El cruce sin IA de la lectura de un comprobante (A1): lo que leyó el modelo
 * se compara con el QR de ARCA (si lo hay) y con las reglas de plata; el QR
 * gana. Todo en centavos (`bigint`). Devuelve el comprobante que se le ofrece
 * a la persona para revisar, el desglose y los avisos; no guarda nada.
 */

import { normalizarCuit } from "../compartido/cuit.ts";
import type {
  ConceptoDeDesglose,
  FilaDeDesglose,
} from "../egresos/desglose.ts";
import {
  esFacturaDelExterior,
  reconocerPaisDelExterior,
  TIPO_FACTURA_DEL_EXTERIOR,
} from "../egresos/exterior.ts";
import { type DatosQr, monedaDeArca, tipoDeArca } from "./qr-arca.ts";

export type Confianza = "alta" | "media" | "baja";

/** Una alícuota leída: el neto y su IVA. */
export type NetoLeido = {
  /** `"21"`, `"10.5"`, `"27"`, `"5"`, `"2.5"` o `"0"`. */
  readonly alicuota: string;
  readonly netoCentavos: bigint;
  readonly ivaCentavos: bigint;
};

/** Lo que el modelo leyó, ya normalizado a centavos y a los valores del sistema. */
export type LecturaComprobante = {
  readonly tipo: string | null;
  readonly puntoVenta: number | null;
  readonly numero: number | null;
  readonly fecha: string | null;
  /** «Fecha de Vto. para el pago» / «Vencimiento», si está impresa. */
  readonly vencimiento: string | null;
  readonly emisorCuit: string | null;
  readonly emisorRazonSocial: string | null;
  readonly emisorPais?: string | null;
  readonly receptorCuit: string | null;
  readonly moneda: "ARS" | "USD" | null;
  readonly tipoCambio: string | null;
  readonly totalCentavos: bigint | null;
  readonly netos: readonly NetoLeido[];
  readonly noGravadoCentavos: bigint;
  readonly exentoCentavos: bigint;
  readonly percepcionIvaCentavos: bigint;
  readonly percepcionesIibb: readonly {
    readonly jurisdiccion: string | null;
    readonly centavos: bigint;
  }[];
  readonly impuestosInternosCentavos: bigint;
  readonly otrosCentavos: bigint;
  /** Por campo: `tipo`, `numero`, `fecha`, `proveedor`, `total`, `desglose`. */
  readonly confianza: Readonly<Record<string, Confianza>>;
};

/** El comprobante que se ofrece para revisar. */
export type ComprobanteCruzado = {
  readonly tipo: string | null;
  readonly puntoVenta: number | null;
  readonly numero: number | null;
  readonly fecha: string | null;
  readonly vencimiento: string | null;
  readonly emisorCuit: string | null;
  readonly emisorRazonSocial: string | null;
  readonly pais: string | null;
  readonly moneda: "ARS" | "USD" | null;
  readonly tipoCambio: string | null;
  readonly totalCentavos: bigint | null;
  /** Vacío en facturas B, C, tickets y todo lo que no da crédito fiscal. */
  readonly desglose: readonly FilaDeDesglose[];
  readonly avisos: readonly string[];
  /** Los campos con confianza baja o sin leer: `tipo`, `numero`, `fecha`, `proveedor`, `total`, `desglose`. */
  readonly dudosos: readonly string[];
  readonly conQr: boolean;
};

const TIPOS_CON_DESGLOSE = new Set(["factura_a", "nc_a", "nd_a"]);

/** ¿Este tipo de comprobante da crédito fiscal (y por eso lleva desglose)? */
export function llevaDesglose(tipo: string | null): boolean {
  return tipo !== null && TIPOS_CON_DESGLOSE.has(tipo);
}

const ALICUOTAS: Readonly<
  Record<string, { neto: ConceptoDeDesglose; iva: ConceptoDeDesglose }>
> = {
  "21": { neto: "neto_21", iva: "iva_21" },
  "10.5": { neto: "neto_105", iva: "iva_105" },
  "27": { neto: "neto_27", iva: "iva_27" },
  "5": { neto: "neto_5", iva: "iva_5" },
  "2.5": { neto: "neto_25", iva: "iva_25" },
};

/** `1234567` centavos → `12.345,67`. Solo para los avisos. */
function enPesos(centavos: bigint): string {
  const negativo = centavos < 0n;
  const absoluto = negativo ? -centavos : centavos;
  const enteros = (absoluto / 100n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const decimales = (absoluto % 100n).toString().padStart(2, "0");
  return `${negativo ? "-" : ""}${enteros},${decimales}`;
}

function numeroFiscal(puntoVenta: number | null, numero: number | null) {
  return `${String(puntoVenta ?? 0).padStart(4, "0")}-${String(numero ?? 0).padStart(8, "0")}`;
}

/** Las filas del desglose a partir de lo leído, y los avisos de lo que no entra tal cual. */
export function desgloseDe(lectura: LecturaComprobante): {
  readonly filas: readonly FilaDeDesglose[];
  readonly avisos: readonly string[];
} {
  const filas: FilaDeDesglose[] = [];
  const avisos: string[] = [];
  const agregar = (
    concepto: ConceptoDeDesglose,
    centavos: bigint,
    jurisdiccion: string | null = null,
  ) => {
    if (centavos > 0n) {
      filas.push({ concepto, jurisdiccion, centavos });
    }
  };
  let otros = lectura.otrosCentavos;
  let noGravado = lectura.noGravadoCentavos;
  for (const { alicuota, netoCentavos, ivaCentavos } of lectura.netos) {
    const conceptos = ALICUOTAS[alicuota];
    if (conceptos !== undefined) {
      agregar(conceptos.neto, netoCentavos);
      agregar(conceptos.iva, ivaCentavos);
    } else if (alicuota === "0") {
      noGravado += netoCentavos + ivaCentavos;
      avisos.push(
        "Hay un neto a alícuota 0 %: se cargó como no gravado. Revisalo.",
      );
    } else {
      otros += netoCentavos + ivaCentavos;
      avisos.push(
        `El sistema no discrimina la alícuota ${alicuota.replace(".", ",")} %: neto e IVA se cargaron juntos en «Otros». Revisalo.`,
      );
    }
  }
  agregar("no_gravado", noGravado);
  agregar("exento", lectura.exentoCentavos);
  agregar("percepcion_iva", lectura.percepcionIvaCentavos);
  for (const { jurisdiccion, centavos } of lectura.percepcionesIibb) {
    if (centavos > 0n && jurisdiccion === null) {
      avisos.push(
        `Hay una percepción de Ingresos Brutos de ${enPesos(centavos)} sin jurisdicción clara: elegila a mano.`,
      );
    }
    agregar("percepcion_iibb", centavos, jurisdiccion);
  }
  agregar("impuestos_internos", lectura.impuestosInternosCentavos);
  agregar("otros", otros);
  return { filas, avisos };
}

/**
 * Hasta dónde una diferencia es redondeo y no un error de lectura: el 2 % del
 * total (pedido de Eduardo, 07/12), con un piso de un peso.
 */
export function toleranciaDeRedondeo(totalCentavos: bigint): bigint {
  const absoluto = totalCentavos < 0n ? -totalCentavos : totalCentavos;
  const dosPorCiento = absoluto / 50n;
  return dosPorCiento > 100n ? dosPorCiento : 100n;
}

/**
 * Lleva el desglose al total exacto: si falta, la diferencia va a «Otros»; si
 * sobra, se descuenta de la fila más grande que la aguante.
 */
export function absorberRedondeo(
  filas: readonly FilaDeDesglose[],
  faltante: bigint,
): readonly FilaDeDesglose[] {
  if (faltante === 0n) {
    return filas;
  }
  if (faltante > 0n) {
    const i = filas.findIndex(({ concepto }) => concepto === "otros");
    if (i === -1) {
      return [
        ...filas,
        { concepto: "otros", jurisdiccion: null, centavos: faltante },
      ];
    }
    return filas.map((fila, j) =>
      j === i ? { ...fila, centavos: fila.centavos + faltante } : fila,
    );
  }
  let mayor = -1;
  let mayorCentavos = 0n;
  filas.forEach(({ centavos }, j) => {
    if (
      centavos + faltante > 0n &&
      (mayor === -1 || centavos > mayorCentavos)
    ) {
      mayor = j;
      mayorCentavos = centavos;
    }
  });
  if (mayor === -1) {
    return filas;
  }
  return filas.map((fila, j) =>
    j === mayor ? { ...fila, centavos: fila.centavos + faltante } : fila,
  );
}

/**
 * Cruza la lectura con el QR y las reglas. `cuitPropio` es el CUIT de SeisM
 * (configuración); sin él no se avisa por el receptor.
 */
/** El CUIT es el de SeisM (si está configurado) o la razón social dice SeisM. */
function esSeism(
  cuit: string | null,
  razonSocial: string | null,
  cuitPropio: string | null,
): boolean {
  return (
    (cuit !== null &&
      cuitPropio !== null &&
      normalizarCuit(cuit) === cuitPropio) ||
    (razonSocial !== null && /\bseism\b/i.test(razonSocial))
  );
}

export function cruzarComprobante(entrada: {
  readonly lectura: LecturaComprobante;
  readonly qr: DatosQr | null;
  readonly qrAjeno: boolean;
  readonly cuitPropio: string | null;
}): ComprobanteCruzado {
  const { lectura, qr, qrAjeno } = entrada;
  const avisos: string[] = [];
  const dudosos = new Set<string>();
  let tipo = lectura.tipo;
  let puntoVenta = lectura.puntoVenta;
  let numero = lectura.numero;
  let fecha = lectura.fecha;
  let emisorCuit = lectura.emisorCuit;
  let moneda = lectura.moneda;
  let tipoCambio = lectura.tipoCambio;
  let total = lectura.totalCentavos;
  let emisorRazonSocial = lectura.emisorRazonSocial;
  let receptorCuit = lectura.receptorCuit;

  // Son compras: SeisM es el receptor. Si la lectura lo puso como emisor (pasa
  // cuando el CUIT de SeisM es el más visible), se da vuelta o se deja vacío.
  if (esSeism(emisorCuit, emisorRazonSocial, entrada.cuitPropio)) {
    const otro =
      receptorCuit !== null &&
      receptorCuit !== emisorCuit &&
      !esSeism(receptorCuit, null, entrada.cuitPropio)
        ? receptorCuit
        : null;
    receptorCuit = emisorCuit;
    emisorCuit = otro;
    if (emisorRazonSocial !== null && /seism/i.test(emisorRazonSocial)) {
      emisorRazonSocial = null;
    }
    if (qr === null) {
      dudosos.add("proveedor");
      avisos.push(
        otro === null
          ? "La lectura tomó a SeisM como si fuera el proveedor: el proveedor quedó sin completar, elegilo a mano."
          : "La lectura confundió a SeisM con el proveedor: se usó el otro CUIT del comprobante. Revisá el proveedor.",
      );
    }
  }

  if (qrAjeno) {
    avisos.push(
      "El código QR no es un QR válido de ARCA (apunta a otra dirección o está dañado): no se usó. Todo salió de la lectura de la imagen.",
    );
  }

  if (qr !== null) {
    const contra: string[] = [];
    const comparar = <T>(
      nombre: string,
      leido: T | null,
      delQr: T,
      escribir: (valor: string) => string = String,
    ) => {
      if (leido !== null && leido !== delQr) {
        contra.push(
          `${nombre}: la imagen dice ${escribir(String(leido))} y el QR ${escribir(String(delQr))}`,
        );
      }
    };
    const arca = tipoDeArca(qr.tipoCmp);
    const monedaQr = qr.moneda === null ? null : monedaDeArca(qr.moneda);
    if (emisorCuit?.length === 11) {
      comparar("CUIT", emisorCuit, qr.cuit);
    }
    comparar("tipo", tipo, arca.tipo ?? "");
    comparar("punto de venta", puntoVenta, qr.puntoVenta);
    comparar("número", numero, qr.numero);
    if (qr.fecha !== null) {
      comparar("fecha", fecha, qr.fecha);
    }
    if (
      qr.importeCentavos !== null &&
      total !== null &&
      (total > qr.importeCentavos
        ? total - qr.importeCentavos
        : qr.importeCentavos - total) > toleranciaDeRedondeo(qr.importeCentavos)
    ) {
      comparar("total", total, qr.importeCentavos, (v) => enPesos(BigInt(v)));
    }
    if (monedaQr !== null) {
      comparar("moneda", moneda, monedaQr);
    }
    if (contra.length > 0) {
      avisos.push(
        `La lectura y el QR no coinciden (${contra.join("; ")}). Gana el QR: revisá que sea el comprobante correcto.`,
      );
    }
    emisorCuit = qr.cuit;
    puntoVenta = qr.puntoVenta;
    numero = qr.numero;
    fecha = qr.fecha ?? fecha;
    total = qr.importeCentavos ?? total;
    if (qr.camposIgnorados.length > 0) {
      avisos.push(
        `El QR del comprobante vino incompleto (${qr.camposIgnorados.join(", ")}): eso salió de la lectura de la imagen, revisalo.`,
      );
    }
    if (arca.tipo !== null) {
      tipo = arca.tipo;
    } else {
      avisos.push(
        `El QR trae un tipo de comprobante (${qr.tipoCmp}) que el sistema no conoce: elegilo a mano.`,
      );
    }
    if (arca.aviso !== undefined) {
      avisos.push(arca.aviso);
    }
    if (qr.moneda === null) {
      // Vino vacía: queda la de la lectura (ya avisado arriba).
    } else if (monedaQr === null) {
      avisos.push(
        `La moneda del comprobante (${qr.moneda}) no es pesos ni dólares: revisala.`,
      );
    } else {
      moneda = monedaQr;
      tipoCambio = monedaQr === "USD" ? qr.cotizacion : null;
    }
    if (qr.tipoCodAut === "A") {
      avisos.push("El comprobante se autorizó con CAEA, no con CAE.");
    }
    if (
      entrada.cuitPropio !== null &&
      qr.tipoDocRec === 80 &&
      qr.nroDocRec !== null &&
      qr.nroDocRec !== entrada.cuitPropio
    ) {
      avisos.push(
        "El receptor del comprobante no es el CUIT de SeisM: puede no ser nuestro.",
      );
    }
  } else if (
    entrada.cuitPropio !== null &&
    receptorCuit !== null &&
    receptorCuit !== entrada.cuitPropio
  ) {
    avisos.push(
      "El receptor leído en el comprobante no es el CUIT de SeisM: puede no ser nuestro.",
    );
  }

  const cuitValido = emisorCuit !== null && normalizarCuit(emisorCuit) !== null;
  if (qr === null && moneda === "USD" && !cuitValido) {
    tipo = TIPO_FACTURA_DEL_EXTERIOR;
    emisorCuit = null;
  }
  const exterior = esFacturaDelExterior(tipo);

  if (emisorCuit !== null && !cuitValido) {
    avisos.push(
      "El CUIT del proveedor tiene un dígito verificador que no cierra: puede estar mal leído.",
    );
    dudosos.add("proveedor");
  }

  let desglose: readonly FilaDeDesglose[] = [];
  if (llevaDesglose(tipo)) {
    const armado = desgloseDe(lectura);
    avisos.push(...armado.avisos);
    desglose = armado.filas;
    const suma = desglose.reduce((s, { centavos }) => s + centavos, 0n);
    if (desglose.length > 0 && total === null) {
      total = suma;
      avisos.push(
        "No se pudo leer el total: se sumó el desglose. Revisalo contra el comprobante.",
      );
      dudosos.add("total");
    } else if (total !== null && desglose.length > 0) {
      const diferencia = suma > total ? suma - total : total - suma;
      if (diferencia > 0n && diferencia <= toleranciaDeRedondeo(total)) {
        // Redondeo del proveedor: no se avisa y se absorbe para que el
        // desglose sume justo el total (si no, no se puede guardar).
        desglose = absorberRedondeo(desglose, total - suma);
      } else if (diferencia > toleranciaDeRedondeo(total)) {
        avisos.push(
          `El desglose leído suma ${enPesos(suma)} y el total es ${enPesos(total)}: no cierra. Revisalo contra el comprobante.`,
        );
        dudosos.add("desglose");
      }
    }
    if (desglose.length === 0) {
      dudosos.add("desglose");
    }
  } else if (tipo !== null && !exterior) {
    avisos.push(
      "Este comprobante no da crédito fiscal de IVA: se carga el total como gasto, sin desglose.",
    );
  }

  if (tipo === "nc_a" || tipo === "nc_b" || tipo === "nc_c") {
    avisos.push(
      "Es una nota de crédito: revisá a qué comprobante corresponde antes de guardarla.",
    );
  }

  const campos: Record<string, boolean> = {
    tipo: tipo === null,
    numero: puntoVenta === null || numero === null,
    fecha: fecha === null,
    proveedor: emisorCuit === null && emisorRazonSocial === null,
    total: total === null,
  };
  for (const [campo, sinLeer] of Object.entries(campos)) {
    const delQr =
      qr !== null &&
      (campo === "numero" ||
        (campo === "fecha" && qr.fecha !== null) ||
        (campo === "total" && qr.importeCentavos !== null));
    if (
      qr !== null &&
      !delQr &&
      qr.camposIgnorados.length > 0 &&
      campo !== "tipo" &&
      campo !== "proveedor" &&
      campo !== "numero"
    ) {
      dudosos.add(campo);
    }
    if (sinLeer || (!delQr && lectura.confianza[campo] === "baja")) {
      dudosos.add(campo);
    }
  }
  if (lectura.confianza.desglose === "baja" && llevaDesglose(tipo)) {
    dudosos.add("desglose");
  }

  return {
    tipo,
    puntoVenta,
    numero,
    fecha,
    // Un vencimiento anterior a la fecha es una lectura cruzada: no se usa.
    vencimiento:
      lectura.vencimiento !== null &&
      (fecha === null || lectura.vencimiento >= fecha)
        ? lectura.vencimiento
        : null,
    emisorCuit,
    emisorRazonSocial,
    pais: exterior ? reconocerPaisDelExterior(lectura.emisorPais ?? "") : null,
    moneda,
    tipoCambio,
    totalCentavos: total,
    desglose,
    avisos,
    dudosos: [...dudosos],
    conQr: qr !== null,
  };
}

/** `0003-00001235`, para mostrar en un aviso. */
export function numeroDeComprobante(
  puntoVenta: number | null,
  numero: number | null,
): string {
  return numeroFiscal(puntoVenta, numero);
}

/** Lo que leyó el modelo de un certificado de retención, normalizado. */
export type LecturaRetencion = {
  readonly tipo: string | null;
  readonly jurisdiccion: string | null;
  readonly numeroCertificado: string | null;
  readonly importeCentavos: bigint | null;
  readonly baseCentavos: bigint | null;
  readonly agenteCuit: string | null;
  readonly sujetoCuit: string | null;
};

/** Los avisos del certificado contra la factura que se cobra: el agente es el cliente y el importe no pasa del neto. */
export function avisosDeRetencion(entrada: {
  readonly lectura: LecturaRetencion;
  readonly cuitDelCliente: string | null;
  readonly netoDeLaFacturaCentavos: bigint | null;
  readonly cuitPropio: string | null;
}): readonly string[] {
  const { lectura } = entrada;
  const avisos: string[] = [];
  if (
    lectura.agenteCuit !== null &&
    normalizarCuit(lectura.agenteCuit) === null
  ) {
    avisos.push(
      "El CUIT del agente de retención tiene un dígito verificador que no cierra: puede estar mal leído.",
    );
  }
  if (
    lectura.agenteCuit !== null &&
    entrada.cuitDelCliente !== null &&
    lectura.agenteCuit !== entrada.cuitDelCliente
  ) {
    avisos.push(
      "El agente de retención del certificado no es el cliente de esta factura: puede ser de otro cobro.",
    );
  }
  if (
    entrada.cuitPropio !== null &&
    lectura.sujetoCuit !== null &&
    lectura.sujetoCuit !== entrada.cuitPropio
  ) {
    avisos.push(
      "El sujeto retenido del certificado no es el CUIT de SeisM: puede no ser nuestro.",
    );
  }
  const neto = entrada.netoDeLaFacturaCentavos;
  if (
    neto !== null &&
    ((lectura.importeCentavos ?? 0n) > neto ||
      (lectura.baseCentavos ?? 0n) > neto)
  ) {
    avisos.push(
      `El certificado supera el neto de la factura (${enPesos(neto)}): revisá importe y base.`,
    );
  }
  if (lectura.importeCentavos === null) {
    avisos.push("No se pudo leer el importe retenido: completalo a mano.");
  }
  return avisos;
}
