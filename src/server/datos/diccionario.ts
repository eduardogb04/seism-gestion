/**
 * El diccionario de datos (O7, DISENO_CONECTOR_MCP §4 ter): qué entidades,
 * campos, medidas y dimensiones puede pedir una IA. Es TEXTO FIJO en el código:
 * nunca se arma con datos ni con nada que escriba una persona. Es también la
 * lista cerrada contra la que se validan `datos.consultar`, `datos.resumir` y
 * `datos.exportar`: lo que no está acá no se puede pedir.
 *
 * Lo que un rol no ve en pantalla se marca `soloAdministrador` y `describir`
 * (y toda validación) lo saca para los demás roles. Hoy las pantallas de estas
 * entidades se leen igual con los dos roles; los sueldos y los impuestos
 * (solo administradores) no entran.
 */

import type { Rol } from "../../puertos/repositorios/usuarios.ts";

export type TipoDeCampo =
  | "texto"
  | "numero"
  | "fecha"
  | "importe"
  | "booleano"
  | "id";

export type Operador =
  | "igual"
  | "distinto"
  | "contiene"
  | "desde"
  | "hasta"
  | "en";

export const OPERADORES: readonly Operador[] = [
  "igual",
  "distinto",
  "contiene",
  "desde",
  "hasta",
  "en",
];

/** Qué operadores admite cada tipo. Un importe no se filtra (se filtra por fecha y por lo demás). */
export const OPERADORES_POR_TIPO: Readonly<
  Record<TipoDeCampo, readonly Operador[]>
> = {
  texto: ["igual", "distinto", "contiene", "en"],
  numero: ["igual", "distinto", "desde", "hasta", "en"],
  fecha: ["igual", "distinto", "desde", "hasta"],
  importe: [],
  booleano: ["igual", "distinto"],
  id: ["igual", "distinto", "en"],
};

export type CampoDelDiccionario = {
  readonly nombre: string;
  readonly tipo: TipoDeCampo;
  readonly significa: string;
  readonly filtrable: boolean;
  readonly ordenable: boolean;
  readonly soloAdministrador?: true;
};

export type EntidadDelDiccionario = {
  readonly nombre: string;
  readonly significa: string;
  readonly campos: readonly CampoDelDiccionario[];
  readonly soloAdministrador?: true;
};

const campo = (
  nombre: string,
  tipo: TipoDeCampo,
  significa: string,
  filtrable = true,
  ordenable = true,
): CampoDelDiccionario => ({ nombre, tipo, significa, filtrable, ordenable });

/** Un campo calculado o importe: se lee pero no se filtra ni se ordena. */
const derivado = (
  nombre: string,
  tipo: TipoDeCampo,
  significa: string,
): CampoDelDiccionario => campo(nombre, tipo, significa, false, false);

const ID = (significa: string) => campo("id", "id", significa, true, false);

export const ENTIDADES: readonly EntidadDelDiccionario[] = [
  {
    nombre: "servicios",
    significa:
      "Los servicios (trabajos) de la consultora, no dados de baja. La etapa es el último estado del servicio.",
    campos: [
      ID("Identificador del servicio."),
      campo("codigo", "texto", "Código legible, por ejemplo SRV-2026-014."),
      campo("titulo", "texto", "Título del servicio."),
      campo("cliente", "texto", "Razón social del cliente."),
      campo("cliente_id", "id", "Identificador del cliente.", true, false),
      campo("grupo", "texto", "Grupo económico del cliente, si tiene."),
      campo("tipo_de_servicio", "texto", "Nombre del tipo de servicio."),
      campo(
        "tipo_de_servicio_id",
        "id",
        "Identificador del tipo de servicio.",
        true,
        false,
      ),
      campo("responsable", "texto", "Nombre del usuario responsable."),
      campo(
        "responsable_id",
        "id",
        "Identificador del usuario responsable.",
        true,
        false,
      ),
      campo("modalidad", "texto", "Modalidad del servicio."),
      campo(
        "fecha_pedido",
        "fecha",
        "Día en que el cliente pidió el servicio.",
      ),
      campo(
        "etapa",
        "texto",
        "Etapa actual: creado, cotizado, adjudicado, en_ejecucion, finalizado, cerrado, perdido, sin_respuesta o cancelado.",
        true,
        false,
      ),
    ],
  },
  {
    nombre: "cotizaciones",
    significa:
      "Las versiones de cotización de cada servicio. El importe es el cotizado, sin IVA.",
    campos: [
      ID("Identificador de la cotización."),
      campo("servicio", "texto", "Código del servicio."),
      campo("cliente", "texto", "Cliente del servicio."),
      campo("version", "numero", "Número de versión (1, 2, ...)."),
      campo("fecha", "fecha", "Día de la cotización."),
      derivado("importe", "importe", "Importe cotizado, sin IVA."),
      campo("moneda", "texto", "Moneda del importe (ARS o USD)."),
      campo("vigencia_dias", "numero", "Días de validez de la oferta."),
    ],
  },
  {
    nombre: "ordenes_de_compra",
    significa:
      "Las órdenes de compra de los clientes por servicio, sin IVA. Incluye las reemplazadas (campo reemplazada).",
    campos: [
      ID("Identificador de la orden de compra."),
      campo("servicio", "texto", "Código del servicio."),
      campo("cliente", "texto", "Cliente del servicio."),
      campo("numero", "texto", "Número de la orden del cliente."),
      campo("fecha", "fecha", "Día de la orden."),
      derivado("importe", "importe", "Importe de la orden, sin IVA."),
      campo("moneda", "texto", "Moneda del importe."),
      campo(
        "reemplazada",
        "booleano",
        "Si otra orden la reemplazó.",
        true,
        false,
      ),
    ],
  },
  {
    nombre: "facturas",
    significa:
      "Los comprobantes de venta no anulados: facturas, notas de débito y notas de crédito (estas restan). El importe es sin IVA; el total con IVA se calcula.",
    campos: [
      ID("Identificador del comprobante."),
      campo("servicio", "texto", "Código del servicio."),
      campo("cliente", "texto", "Cliente del servicio."),
      campo("numero", "texto", "Número del comprobante."),
      campo("tipo", "texto", "factura, nota_debito o nota_credito."),
      campo(
        "adicional",
        "booleano",
        "Si es una factura adicional (no consume la orden de compra).",
        true,
        false,
      ),
      campo("anticipo", "booleano", "Si es un anticipo.", true, false),
      campo("fecha", "fecha", "Día de emisión."),
      campo("vencimiento", "fecha", "Día de vencimiento del cobro."),
      derivado(
        "importe",
        "importe",
        "Importe sin IVA (positivo; una nota de crédito resta).",
      ),
      derivado("total_con_iva", "importe", "Importe más IVA."),
      campo("moneda", "texto", "Moneda del importe."),
      campo(
        "alicuota_iva",
        "numero",
        "Alícuota de IVA en décimas de punto (210 = 21 %).",
        true,
        false,
      ),
    ],
  },
  {
    nombre: "cobros",
    significa:
      "Los cobros registrados contra facturas, no anulados. El importe más la retención cancelan deuda de la factura.",
    campos: [
      ID("Identificador del cobro."),
      campo("factura", "texto", "Número de la factura cobrada."),
      campo("servicio", "texto", "Código del servicio."),
      campo("cliente", "texto", "Cliente del servicio."),
      campo("fecha", "fecha", "Día del cobro."),
      derivado(
        "importe",
        "importe",
        "Importe cobrado, en la moneda de la factura.",
      ),
      derivado(
        "retencion",
        "importe",
        "Retención descontada en el cobro (vacío si no hubo).",
      ),
      campo("moneda", "texto", "Moneda del importe."),
    ],
  },
  {
    nombre: "ajustes",
    significa:
      "Los ajustes de facturación de un servicio (lo que se suma o resta a facturar), no dados de baja.",
    campos: [
      ID("Identificador del ajuste."),
      campo("servicio", "texto", "Código del servicio."),
      campo("cliente", "texto", "Cliente del servicio."),
      campo("clase", "texto", "Clase del ajuste."),
      campo("concepto", "texto", "Concepto escrito por quien lo cargó."),
      campo("estado", "texto", "pendiente, aprobado o rechazado."),
      derivado("importe", "importe", "Importe del ajuste, sin IVA."),
      campo("moneda", "texto", "Moneda del importe."),
    ],
  },
  {
    nombre: "egresos",
    significa:
      "Los gastos y compras (egresos) no dados de baja. El importe es el total del egreso; lo pagado sale de los pagos.",
    campos: [
      ID("Identificador del egreso."),
      campo("fecha", "fecha", "Día del egreso."),
      campo("concepto", "texto", "Concepto."),
      campo("centro_de_costo", "texto", "Nombre del centro de costo."),
      campo("proveedor", "texto", "Razón social del proveedor, si tiene."),
      campo(
        "servicio",
        "texto",
        "Código del servicio al que se imputa, si tiene.",
      ),
      campo(
        "numero_comprobante",
        "texto",
        "Número del comprobante del proveedor.",
      ),
      campo("vencimiento", "fecha", "Día de vencimiento del pago."),
      derivado("importe", "importe", "Total del egreso."),
      campo("moneda", "texto", "Moneda del importe."),
    ],
  },
  {
    nombre: "pagos",
    significa: "Los pagos hechos contra egresos, no anulados.",
    campos: [
      ID("Identificador del pago."),
      campo("egreso", "texto", "Concepto del egreso pagado."),
      campo("egreso_id", "id", "Identificador del egreso pagado.", true, false),
      campo("fecha", "fecha", "Día del pago."),
      derivado(
        "importe",
        "importe",
        "Lo que cancela de la deuda, en la moneda del egreso.",
      ),
      campo("moneda", "texto", "Moneda del importe."),
    ],
  },
  {
    nombre: "vencimientos",
    significa:
      "Los vencimientos de trabajos y contratos de cada servicio, no dados de baja.",
    campos: [
      ID("Identificador del vencimiento."),
      campo("servicio", "texto", "Código del servicio."),
      campo("cliente", "texto", "Cliente del servicio."),
      campo("fecha", "fecha", "Día del vencimiento."),
      campo("descripcion", "texto", "Qué vence."),
      campo("clase", "texto", "trabajo o contrato."),
      campo("estado", "texto", "pendiente, renovado o descartado."),
      campo(
        "patente_camion",
        "texto",
        "Patente del tractor, si es de un camión.",
      ),
    ],
  },
  {
    nombre: "clientes",
    significa: "Los clientes del catálogo, no dados de baja.",
    campos: [
      ID("Identificador del cliente."),
      campo("razon_social", "texto", "Razón social."),
      campo("nombre_corto", "texto", "Nombre corto, si tiene."),
      campo("cuit", "texto", "CUIT."),
      campo("grupo", "texto", "Grupo económico, si tiene."),
      campo("localidad", "texto", "Localidad."),
      campo("provincia", "texto", "Provincia."),
    ],
  },
  {
    nombre: "proveedores",
    significa: "Los proveedores del catálogo, no dados de baja.",
    campos: [
      ID("Identificador del proveedor."),
      campo("razon_social", "texto", "Razón social."),
      campo("nombre_corto", "texto", "Nombre corto, si tiene."),
      campo("cuit", "texto", "CUIT, si tiene."),
      campo("rubro", "texto", "Rubro, si tiene."),
    ],
  },
  {
    nombre: "camiones",
    significa: "Los camiones de los clientes, no dados de baja.",
    campos: [
      ID("Identificador del camión."),
      campo("cliente", "texto", "Razón social del dueño."),
      campo("tipo", "texto", "Tipo de camión."),
      campo("patente_tractor", "texto", "Patente del tractor."),
      campo("marca_tractor", "texto", "Marca del tractor."),
      campo("anio_tractor", "numero", "Año del tractor."),
      campo("patente_cisterna", "texto", "Patente de la cisterna, si tiene."),
      campo("capacidad_litros", "numero", "Capacidad en litros."),
    ],
  },
];

export const DIMENSIONES = [
  "cliente",
  "grupo",
  "tipo_de_servicio",
  "responsable",
  "etapa",
  "mes",
  "moneda",
] as const;
export type Dimension = (typeof DIMENSIONES)[number];

export const NOMBRES_DE_MEDIDA = [
  "facturado",
  "cobrado",
  "por_cobrar",
  "egresos",
  "pagado",
  "por_pagar",
  "margen",
  "cantidad_de_servicios",
] as const;
export type NombreDeMedida = (typeof NOMBRES_DE_MEDIDA)[number];

const DIMENSIONES_DE_PLATA: readonly Dimension[] = DIMENSIONES;
const DIMENSIONES_DE_SERVICIOS: readonly Dimension[] = DIMENSIONES.filter(
  (d) => d !== "moneda",
);

export type MedidaDelDiccionario = {
  readonly nombre: NombreDeMedida;
  readonly definicion: string;
  readonly valor: "importe" | "numero";
  /** Dimensiones por las que se puede agrupar. En las de plata, la moneda siempre separa los importes. */
  readonly dimensiones: readonly Dimension[];
  readonly soloAdministrador?: true;
};

export const MEDIDAS: readonly MedidaDelDiccionario[] = [
  {
    nombre: "facturado",
    definicion:
      "Total con IVA de las facturas, facturas adicionales y notas de débito no anuladas, menos las notas de crédito asociadas con IVA (el mismo neto del avance del servicio). Cuenta por la fecha de emisión.",
    valor: "importe",
    dimensiones: DIMENSIONES_DE_PLATA,
  },
  {
    nombre: "cobrado",
    definicion:
      "Importe de los cobros no anulados más sus retenciones (lo que cancela deuda de las facturas, como el avance del servicio). Cuenta por la fecha del cobro y la moneda de la factura.",
    valor: "importe",
    dimensiones: DIMENSIONES_DE_PLATA,
  },
  {
    nombre: "por_cobrar",
    definicion:
      "Saldo hoy de las facturas con IVA, neto de notas de crédito, cobros y retenciones: el mismo saldo de la pantalla Por cobrar. Se toman las facturas emitidas entre desde y hasta.",
    valor: "importe",
    dimensiones: DIMENSIONES_DE_PLATA,
  },
  {
    nombre: "egresos",
    definicion:
      "Total de los egresos no dados de baja, según la fecha del egreso. Los que no se imputan a un servicio quedan como (sin servicio) en las dimensiones del servicio.",
    valor: "importe",
    dimensiones: DIMENSIONES_DE_PLATA,
  },
  {
    nombre: "pagado",
    definicion:
      "Importe de los pagos no anulados (lo que cancelan de la deuda del egreso), según la fecha del pago y la moneda del egreso.",
    valor: "importe",
    dimensiones: DIMENSIONES_DE_PLATA,
  },
  {
    nombre: "por_pagar",
    definicion:
      "Saldo hoy de los egresos (total menos pagos): el mismo saldo de la pantalla Por pagar. Se toman los egresos con fecha entre desde y hasta.",
    valor: "importe",
    dimensiones: DIMENSIONES_DE_PLATA,
  },
  {
    nombre: "margen",
    definicion:
      "Facturado sin IVA (neto de notas de crédito) menos los egresos de centros de costo de proyecto imputados al servicio, por moneda y sin convertir. Solo cuenta lo que tiene servicio. Cuenta por la fecha de cada comprobante y egreso.",
    valor: "importe",
    dimensiones: DIMENSIONES_DE_PLATA,
  },
  {
    nombre: "cantidad_de_servicios",
    definicion:
      "Cantidad de servicios no dados de baja con fecha de pedido entre desde y hasta.",
    valor: "numero",
    dimensiones: DIMENSIONES_DE_SERVICIOS,
  },
];

export const DIMENSIONES_DOCUMENTADAS: Readonly<Record<Dimension, string>> = {
  cliente: "Razón social del cliente del servicio.",
  grupo: "Grupo económico del cliente (sin grupo si no tiene).",
  tipo_de_servicio: "Tipo de servicio del catálogo.",
  responsable: "Usuario responsable del servicio.",
  etapa: "Etapa actual del servicio.",
  mes: "Mes (aaaa-mm) de la fecha por la que cuenta la medida.",
  moneda:
    "Moneda de los importes (ARS o USD): nunca se mezclan ni se convierten.",
};

/** Texto fijo para `datos.describir`. */
export const DICCIONARIO = {
  avisoGeneral:
    "Las cuentas de plata las hace el sistema con sus reglas (centavos, moneda, IVA, saldos): pedí un resumen con datos.resumir y no sumes importes a mano. Las monedas no se mezclan ni se convierten. Los importes vienen como { centavos: texto, moneda }. Un tablero armado con estos datos es una foto: para actualizarlo, volvé a pedir los datos.",
  entidades: ENTIDADES,
  medidas: MEDIDAS,
  dimensiones: DIMENSIONES_DOCUMENTADAS,
  operadores: OPERADORES_POR_TIPO,
} as const;

/** Lo que el rol puede ver: las entidades, campos y medidas que no son solo de administradores. */
export function entidadesPara(
  rol: Rol,
  entidades: readonly EntidadDelDiccionario[] = ENTIDADES,
): readonly EntidadDelDiccionario[] {
  const esAdmin = rol === "administrador";
  return entidades
    .filter((e) => esAdmin || e.soloAdministrador !== true)
    .map((e) => ({
      ...e,
      campos: e.campos.filter((c) => esAdmin || c.soloAdministrador !== true),
    }));
}

export function medidasPara(
  rol: Rol,
  medidas: readonly MedidaDelDiccionario[] = MEDIDAS,
): readonly MedidaDelDiccionario[] {
  return medidas.filter(
    (m) => rol === "administrador" || m.soloAdministrador !== true,
  );
}

export function diccionarioPara(
  rol: Rol,
  fuente: {
    readonly entidades: readonly EntidadDelDiccionario[];
    readonly medidas: readonly MedidaDelDiccionario[];
  } = { entidades: ENTIDADES, medidas: MEDIDAS },
) {
  return {
    aviso: DICCIONARIO.avisoGeneral,
    entidades: entidadesPara(rol, fuente.entidades).map((e) => ({
      nombre: e.nombre,
      significa: e.significa,
      campos: e.campos.map((c) => ({
        nombre: c.nombre,
        tipo: c.tipo,
        significa: c.significa,
        filtrable: c.filtrable,
        ordenable: c.ordenable,
        operadores: c.filtrable ? OPERADORES_POR_TIPO[c.tipo] : [],
      })),
    })),
    medidas: medidasPara(rol, fuente.medidas).map((m) => ({
      nombre: m.nombre,
      definicion: m.definicion,
      valor: m.valor,
      dimensiones: m.dimensiones,
    })),
    dimensiones: DIMENSIONES_DOCUMENTADAS,
    filtrosDeResumen: {
      cliente: "id del cliente (uuid, de datos.consultar clientes).",
      tipo_de_servicio: "id del tipo de servicio.",
      responsable: "id del usuario responsable.",
      etapa: "una etapa de servicio.",
    },
  };
}
