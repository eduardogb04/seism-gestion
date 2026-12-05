/**
 * El detalle fila por fila de `datos.consultar` (O7): cada entidad del
 * diccionario con su consulta de Prisma. El `where` y el `orderBy` se arman
 * SOLO desde la lista cerrada del diccionario (`validarConsulta`) y las rutas
 * de acá: nunca con SQL a mano ni con texto que mande el llamador. Todo
 * excluye lo dado de baja (`eliminadoEn`).
 */

import { crearImporte } from "../../dominio/compartido/importe.ts";
import type { AlicuotaIva } from "../../dominio/servicios/factura.ts";
import { totalConIva } from "../../dominio/servicios/factura.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import type { ConsultaValidada, FiltroValidado } from "./consulta-nucleo.ts";

type Registro = Record<string, unknown>;

type Delegado = {
  findMany(args: unknown): Promise<Registro[]>;
  count(args: unknown): Promise<number>;
};

type CampoMapeado = {
  /** Camino en el `where` / `orderBy` de Prisma (para filtrar y ordenar). */
  readonly ruta?: readonly string[];
  /** Si el filtro no es un camino simple. */
  readonly donde?: (filtro: FiltroValidado) => Promise<Registro> | Registro;
  readonly leer: (
    fila: Registro,
    etapas: ReadonlyMap<string, string>,
  ) => unknown;
};

type EntidadMapeada = {
  readonly delegado: (prisma: unknown) => Delegado;
  readonly base: Registro;
  readonly select: Registro;
  readonly campos: Readonly<Record<string, CampoMapeado>>;
};

const dentro = (fila: unknown, ...camino: string[]): unknown => {
  let actual: unknown = fila;
  for (const clave of camino) {
    if (actual === null || actual === undefined) {
      return null;
    }
    actual = (actual as Registro)[clave];
  }
  return actual ?? null;
};

const texto =
  (...camino: string[]) =>
  (fila: Registro) => {
    const v = dentro(fila, ...camino);
    return v === null ? null : String(v);
  };
const dia =
  (...camino: string[]) =>
  (fila: Registro) => {
    const v = dentro(fila, ...camino);
    return v instanceof Date ? v.toISOString().slice(0, 10) : null;
  };
const importe = (centavos: string, moneda: string) => (fila: Registro) => {
  const c = dentro(fila, centavos);
  const m = dentro(fila, moneda);
  return c === null || m === null
    ? null
    : { centavos: String(c), moneda: String(m) };
};
const campoSimple = (
  ruta: readonly string[],
  leer: CampoMapeado["leer"],
): CampoMapeado => ({ ruta, leer });
const campoDeTexto = (...ruta: string[]): CampoMapeado =>
  campoSimple(ruta, texto(...ruta));
const campoDeDia = (...ruta: string[]): CampoMapeado =>
  campoSimple(ruta, dia(...ruta));
const campoNumerico = (...ruta: string[]): CampoMapeado =>
  campoSimple(ruta, (f) => {
    const v = dentro(f, ...ruta);
    return v === null ? null : Number(v);
  });
const campoBooleano = (clave: string): CampoMapeado =>
  campoSimple([clave], (f) => dentro(f, clave) === true);
const campoId = (...ruta: string[]): CampoMapeado => campoDeTexto(...ruta);
const soloLeer = (leer: CampoMapeado["leer"]): CampoMapeado => ({ leer });

const NO_ELIMINADO = { eliminadoEn: null };
const DEL_SERVICIO = {
  servicio: {
    select: { codigo: true, cliente: { select: { razonSocial: true } } },
  },
} as const;
const servicioYCliente = {
  servicio: campoDeTexto("servicio", "codigo"),
  cliente: campoDeTexto("servicio", "cliente", "razonSocial"),
};

/** La etapa de cada servicio: el último evento de su historial. */
export async function etapasDeServicios(
  ids?: readonly string[],
): Promise<Map<string, string>> {
  const eventos = (await (
    armado().prisma.servicioEvento as unknown as Delegado
  ).findMany({
    where: ids === undefined ? {} : { servicioId: { in: [...ids] } },
    orderBy: [{ servicioId: "asc" }, { posicion: "asc" }],
    select: { servicioId: true, a: true },
  })) as { servicioId: string; a: string }[];
  const etapas = new Map<string, string>();
  for (const { servicioId, a } of eventos) {
    etapas.set(servicioId, a);
  }
  return etapas;
}

async function dondeDeEtapa(filtro: FiltroValidado): Promise<Registro> {
  const etapas = await etapasDeServicios();
  const pedidas = new Set(
    (Array.isArray(filtro.valor) ? filtro.valor : [filtro.valor]).map(String),
  );
  const ids = [...etapas].filter(([, e]) => pedidas.has(e)).map(([id]) => id);
  return filtro.operador === "distinto"
    ? { id: { notIn: ids } }
    : { id: { in: ids } };
}

const usuario = (f: Registro) => ({
  nombre: dentro(f, "responsable", "nombre"),
  email: dentro(f, "responsable", "email"),
});

export const ENTIDADES_MAPEADAS: Readonly<Record<string, EntidadMapeada>> = {
  servicios: {
    delegado: (p) => (p as { servicio: Delegado }).servicio,
    base: NO_ELIMINADO,
    select: {
      id: true,
      codigo: true,
      titulo: true,
      modalidad: true,
      fechaPedido: true,
      clienteId: true,
      cliente: {
        select: { razonSocial: true, grupo: { select: { nombre: true } } },
      },
      tipoServicioId: true,
      tipoServicio: { select: { nombre: true } },
      responsableId: true,
      responsable: { select: { nombre: true, email: true } },
    },
    campos: {
      id: campoId("id"),
      codigo: campoDeTexto("codigo"),
      titulo: campoDeTexto("titulo"),
      cliente: campoDeTexto("cliente", "razonSocial"),
      cliente_id: campoId("clienteId"),
      grupo: campoDeTexto("cliente", "grupo", "nombre"),
      tipo_de_servicio: campoDeTexto("tipoServicio", "nombre"),
      tipo_de_servicio_id: campoId("tipoServicioId"),
      responsable: {
        ruta: ["responsable", "nombre"],
        leer: (f) => {
          const { nombre, email } = usuario(f);
          return nombre === null
            ? email === null
              ? null
              : String(email)
            : String(nombre);
        },
      },
      responsable_id: campoId("responsableId"),
      modalidad: campoDeTexto("modalidad"),
      fecha_pedido: campoDeDia("fechaPedido"),
      etapa: {
        donde: dondeDeEtapa,
        leer: (f, etapas) => etapas.get(String(f.id)) ?? null,
      },
    },
  },
  cotizaciones: {
    delegado: (p) => (p as { cotizacion: Delegado }).cotizacion,
    base: NO_ELIMINADO,
    select: {
      id: true,
      version: true,
      fecha: true,
      importeCentavos: true,
      importeMoneda: true,
      vigenciaDias: true,
      ...DEL_SERVICIO,
    },
    campos: {
      id: campoId("id"),
      ...servicioYCliente,
      version: campoNumerico("version"),
      fecha: campoDeDia("fecha"),
      importe: soloLeer(importe("importeCentavos", "importeMoneda")),
      moneda: campoDeTexto("importeMoneda"),
      vigencia_dias: campoNumerico("vigenciaDias"),
    },
  },
  ordenes_de_compra: {
    delegado: (p) => (p as { ordenCompra: Delegado }).ordenCompra,
    base: NO_ELIMINADO,
    select: {
      id: true,
      numero: true,
      fecha: true,
      importeCentavos: true,
      importeMoneda: true,
      reemplazadaEn: true,
      ...DEL_SERVICIO,
    },
    campos: {
      id: campoId("id"),
      ...servicioYCliente,
      numero: campoDeTexto("numero"),
      fecha: campoDeDia("fecha"),
      importe: soloLeer(importe("importeCentavos", "importeMoneda")),
      moneda: campoDeTexto("importeMoneda"),
      reemplazada: {
        donde: (filtro) => {
          const quiere =
            (filtro.valor === true) === (filtro.operador === "igual");
          return quiere
            ? { reemplazadaEn: { not: null } }
            : { reemplazadaEn: null };
        },
        leer: (f) => dentro(f, "reemplazadaEn") !== null,
      },
    },
  },
  facturas: {
    delegado: (p) => (p as { factura: Delegado }).factura,
    base: NO_ELIMINADO,
    select: {
      id: true,
      numero: true,
      tipo: true,
      adicional: true,
      anticipo: true,
      fecha: true,
      vencimiento: true,
      importeCentavos: true,
      importeMoneda: true,
      alicuotaIva: true,
      ...DEL_SERVICIO,
    },
    campos: {
      id: campoId("id"),
      ...servicioYCliente,
      numero: campoDeTexto("numero"),
      tipo: campoDeTexto("tipo"),
      adicional: campoBooleano("adicional"),
      anticipo: campoBooleano("anticipo"),
      fecha: campoDeDia("fecha"),
      vencimiento: campoDeDia("vencimiento"),
      importe: soloLeer(importe("importeCentavos", "importeMoneda")),
      total_con_iva: soloLeer((f) => {
        const centavos = dentro(f, "importeCentavos");
        const moneda = dentro(f, "importeMoneda");
        if (centavos === null || moneda === null) {
          return null;
        }
        const total = totalConIva(
          crearImporte(BigInt(centavos as bigint), moneda as "ARS" | "USD"),
          Number(dentro(f, "alicuotaIva")) as AlicuotaIva,
        );
        return { centavos: String(total.centavos), moneda: total.moneda };
      }),
      moneda: campoDeTexto("importeMoneda"),
      alicuota_iva: campoNumerico("alicuotaIva"),
    },
  },
  cobros: {
    delegado: (p) => (p as { cobro: Delegado }).cobro,
    base: { ...NO_ELIMINADO, factura: { eliminadoEn: null } },
    select: {
      id: true,
      fecha: true,
      importeCentavos: true,
      importeMoneda: true,
      retencionCentavos: true,
      factura: {
        select: {
          numero: true,
          servicio: {
            select: {
              codigo: true,
              cliente: { select: { razonSocial: true } },
            },
          },
        },
      },
    },
    campos: {
      id: campoId("id"),
      factura: campoDeTexto("factura", "numero"),
      servicio: campoDeTexto("factura", "servicio", "codigo"),
      cliente: campoDeTexto("factura", "servicio", "cliente", "razonSocial"),
      fecha: campoDeDia("fecha"),
      importe: soloLeer(importe("importeCentavos", "importeMoneda")),
      retencion: soloLeer((f) => {
        const c = dentro(f, "retencionCentavos");
        return c === null || c === 0n
          ? null
          : { centavos: String(c), moneda: String(dentro(f, "importeMoneda")) };
      }),
      moneda: campoDeTexto("importeMoneda"),
    },
  },
  ajustes: {
    delegado: (p) => (p as { ajusteFacturacion: Delegado }).ajusteFacturacion,
    base: NO_ELIMINADO,
    select: {
      id: true,
      clase: true,
      concepto: true,
      estado: true,
      importeCentavos: true,
      importeMoneda: true,
      ...DEL_SERVICIO,
    },
    campos: {
      id: campoId("id"),
      ...servicioYCliente,
      clase: campoDeTexto("clase"),
      concepto: campoDeTexto("concepto"),
      estado: campoDeTexto("estado"),
      importe: soloLeer(importe("importeCentavos", "importeMoneda")),
      moneda: campoDeTexto("importeMoneda"),
    },
  },
  egresos: {
    delegado: (p) => (p as { egreso: Delegado }).egreso,
    base: NO_ELIMINADO,
    select: {
      id: true,
      fecha: true,
      concepto: true,
      numeroComprobante: true,
      vencimiento: true,
      importeCentavos: true,
      importeMoneda: true,
      centroCosto: { select: { nombre: true } },
      proveedor: { select: { razonSocial: true } },
      servicio: { select: { codigo: true } },
    },
    campos: {
      id: campoId("id"),
      fecha: campoDeDia("fecha"),
      concepto: campoDeTexto("concepto"),
      centro_de_costo: campoDeTexto("centroCosto", "nombre"),
      proveedor: campoDeTexto("proveedor", "razonSocial"),
      servicio: campoDeTexto("servicio", "codigo"),
      numero_comprobante: campoDeTexto("numeroComprobante"),
      vencimiento: campoDeDia("vencimiento"),
      importe: soloLeer(importe("importeCentavos", "importeMoneda")),
      moneda: campoDeTexto("importeMoneda"),
    },
  },
  pagos: {
    delegado: (p) => (p as { pago: Delegado }).pago,
    base: { ...NO_ELIMINADO, egreso: { eliminadoEn: null } },
    select: {
      id: true,
      egresoId: true,
      fecha: true,
      importeCentavos: true,
      importeMoneda: true,
      egreso: { select: { concepto: true } },
    },
    campos: {
      id: campoId("id"),
      egreso: campoDeTexto("egreso", "concepto"),
      egreso_id: campoId("egresoId"),
      fecha: campoDeDia("fecha"),
      importe: soloLeer(importe("importeCentavos", "importeMoneda")),
      moneda: campoDeTexto("importeMoneda"),
    },
  },
  vencimientos: {
    delegado: (p) =>
      (p as { servicioVencimiento: Delegado }).servicioVencimiento,
    base: NO_ELIMINADO,
    select: {
      id: true,
      fecha: true,
      descripcion: true,
      clase: true,
      estado: true,
      camion: { select: { patenteTractor: true } },
      ...DEL_SERVICIO,
    },
    campos: {
      id: campoId("id"),
      ...servicioYCliente,
      fecha: campoDeDia("fecha"),
      descripcion: campoDeTexto("descripcion"),
      clase: campoDeTexto("clase"),
      estado: campoDeTexto("estado"),
      patente_camion: campoDeTexto("camion", "patenteTractor"),
    },
  },
  clientes: {
    delegado: (p) => (p as { cliente: Delegado }).cliente,
    base: NO_ELIMINADO,
    select: {
      id: true,
      razonSocial: true,
      nombreCorto: true,
      cuit: true,
      localidad: true,
      provincia: true,
      grupo: { select: { nombre: true } },
    },
    campos: {
      id: campoId("id"),
      razon_social: campoDeTexto("razonSocial"),
      nombre_corto: campoDeTexto("nombreCorto"),
      cuit: campoDeTexto("cuit"),
      grupo: campoDeTexto("grupo", "nombre"),
      localidad: campoDeTexto("localidad"),
      provincia: campoDeTexto("provincia"),
    },
  },
  proveedores: {
    delegado: (p) => (p as { proveedor: Delegado }).proveedor,
    base: NO_ELIMINADO,
    select: {
      id: true,
      razonSocial: true,
      nombreCorto: true,
      cuit: true,
      rubro: true,
    },
    campos: {
      id: campoId("id"),
      razon_social: campoDeTexto("razonSocial"),
      nombre_corto: campoDeTexto("nombreCorto"),
      cuit: campoDeTexto("cuit"),
      rubro: campoDeTexto("rubro"),
    },
  },
  camiones: {
    delegado: (p) => (p as { camion: Delegado }).camion,
    base: NO_ELIMINADO,
    select: {
      id: true,
      tipo: true,
      patenteTractor: true,
      marcaTractor: true,
      anioTractor: true,
      patenteCisterna: true,
      capacidadLitros: true,
      cliente: { select: { razonSocial: true } },
    },
    campos: {
      id: campoId("id"),
      cliente: campoDeTexto("cliente", "razonSocial"),
      tipo: campoDeTexto("tipo"),
      patente_tractor: campoDeTexto("patenteTractor"),
      marca_tractor: campoDeTexto("marcaTractor"),
      anio_tractor: campoNumerico("anioTractor"),
      patente_cisterna: campoDeTexto("patenteCisterna"),
      capacidad_litros: campoNumerico("capacidadLitros"),
    },
  },
};

const anidar = (ruta: readonly string[], clausula: Registro): Registro =>
  ruta.reduceRight<Registro>(
    (interior, clave) => ({ [clave]: interior }),
    clausula,
  );

function clausulaDe(filtro: FiltroValidado): Registro {
  const { campo, operador, valor } = filtro;
  const insensible = campo.tipo === "texto" ? { mode: "insensitive" } : {};
  switch (operador) {
    case "igual":
    case "distinto":
      return { equals: valor, ...insensible };
    case "contiene":
      return { contains: valor, ...insensible };
    case "desde":
      return { gte: valor };
    case "hasta":
      return { lte: valor };
    case "en":
      return { in: valor, ...insensible };
  }
}

async function condicionDe(
  nombre: string,
  mapeada: EntidadMapeada,
  filtro: FiltroValidado,
): Promise<Registro> {
  const campo = mapeada.campos[filtro.campo.nombre];
  if (
    campo === undefined ||
    (campo.ruta === undefined && campo.donde === undefined)
  ) {
    throw new Error(
      `El campo ${nombre}.${filtro.campo.nombre} no se puede filtrar.`,
    );
  }
  if (campo.donde !== undefined) {
    return campo.donde(filtro);
  }
  const condicion = anidar(campo.ruta as readonly string[], clausulaDe(filtro));
  return filtro.operador === "distinto" ? { NOT: condicion } : condicion;
}

export async function armarWhere(
  consulta: ConsultaValidada,
): Promise<Registro> {
  const mapeada = ENTIDADES_MAPEADAS[consulta.entidad.nombre] as EntidadMapeada;
  const condiciones = await Promise.all(
    consulta.filtros.map((f) =>
      condicionDe(consulta.entidad.nombre, mapeada, f),
    ),
  );
  return { AND: [mapeada.base, ...condiciones] };
}

export type FilaConsultada = Readonly<Record<string, unknown>>;

/** Una página (o todo hasta `tope`) del detalle, con los campos pedidos. */
export async function consultarEntidad(
  consulta: ConsultaValidada,
  paginacion: { readonly saltear: number; readonly cantidad: number },
): Promise<{ total: number; filas: FilaConsultada[] }> {
  const mapeada = ENTIDADES_MAPEADAS[consulta.entidad.nombre] as EntidadMapeada;
  const delegado = mapeada.delegado(armado().prisma);
  const where = await armarWhere(consulta);
  const ordenCampo =
    consulta.orden === null
      ? undefined
      : mapeada.campos[consulta.orden.campo.nombre]?.ruta;
  const orderBy = [
    ...(consulta.orden !== null && ordenCampo !== undefined
      ? [anidar(ordenCampo, { sort: consulta.orden.sentido })]
      : []),
    { id: "asc" },
  ].map((o) => reemplazarSort(o as Registro));
  const [total, crudas] = await Promise.all([
    delegado.count({ where }),
    delegado.findMany({
      where,
      select: mapeada.select,
      orderBy,
      skip: paginacion.saltear,
      take: paginacion.cantidad,
    }),
  ]);
  const necesitaEtapa = consulta.campos.some((c) => c.nombre === "etapa");
  const etapas = necesitaEtapa
    ? await etapasDeServicios(crudas.map((f) => String(f.id)))
    : new Map<string, string>();
  const filas = crudas.map((fila) =>
    Object.fromEntries(
      consulta.campos.map((c) => [
        c.nombre,
        (mapeada.campos[c.nombre] as CampoMapeado).leer(fila, etapas),
      ]),
    ),
  );
  return { total, filas };
}

/** `{ a: { b: { sort: "asc" } } }` → `{ a: { b: "asc" } }` (la forma de `orderBy`). */
function reemplazarSort(o: Registro): Registro {
  return Object.fromEntries(
    Object.entries(o).map(([k, v]) => {
      if (v !== null && typeof v === "object") {
        const interno = v as Registro;
        return [k, "sort" in interno ? interno.sort : reemplazarSort(interno)];
      }
      return [k, v];
    }),
  );
}
