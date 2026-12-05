/**
 * La parte pura de `datos.resumir` (O7): agrupa y suma los hechos (cada uno un
 * importe con su fecha y su servicio) con las funciones de importe del dominio,
 * en centavos (`BigInt`), sin mezclar monedas. Qué hechos entran a cada medida
 * lo decide `resumen.ts` con las cuentas que ya usan las pantallas.
 */

import { z } from "zod";
import type { Importe, Moneda } from "../../dominio/compartido/importe.ts";
import { MONEDAS } from "../../dominio/compartido/importe.ts";
import { sumaEn } from "../../dominio/servicios/avance.ts";
import { ESTADOS_SERVICIO } from "../../dominio/servicios/estados.ts";
import type { Rol } from "../../puertos/repositorios/usuarios.ts";
import { RechazoPorCampos } from "../operaciones/operacion.ts";
import {
  DIMENSIONES,
  type Dimension,
  MEDIDAS,
  type MedidaDelDiccionario,
  medidasPara,
  NOMBRES_DE_MEDIDA,
  type NombreDeMedida,
} from "./diccionario.ts";

export const ANIOS_MAXIMOS = 5;

const DIA = /^\d{4}-\d{2}-\d{2}$/;

export const ESQUEMA_DE_DIA = z
  .string()
  .regex(DIA, "Usá el formato aaaa-mm-dd.");

export const CAMPOS_DE_RESUMEN = {
  medida: z.enum(NOMBRES_DE_MEDIDA),
  agrupar_por: z
    .array(z.enum(DIMENSIONES))
    .max(2)
    .refine((d) => new Set(d).size === d.length, "No repitas dimensiones.")
    .optional(),
  desde: ESQUEMA_DE_DIA,
  hasta: ESQUEMA_DE_DIA,
  moneda: z.enum(MONEDAS).optional(),
  filtros: z
    .object({
      cliente: z.uuid().optional(),
      tipo_de_servicio: z.uuid().optional(),
      responsable: z.uuid().optional(),
      etapa: z.enum(ESTADOS_SERVICIO).optional(),
    })
    .strict()
    .optional(),
};

export const ESQUEMA_DE_RESUMEN = z.object(CAMPOS_DE_RESUMEN).strict();

export type PedidoDeResumen = z.output<typeof ESQUEMA_DE_RESUMEN>;

export type InfoDeServicio = {
  readonly clienteId: string;
  readonly cliente: string;
  readonly grupo: string | null;
  readonly tipoId: string;
  readonly tipo: string;
  readonly responsableId: string;
  readonly responsable: string;
  readonly etapa: string;
};

/** Un dato que suma a una medida: importe (o `null` para contar uno), fecha `aaaa-mm-dd` y servicio. */
export type Hecho = {
  readonly fecha: string;
  readonly servicioId: string | null;
  readonly importe: Importe<Moneda> | null;
};

export type FilaDeResumen = Readonly<
  Record<string, string | number | { centavos: string; moneda: string }>
> & { valor: { centavos: string; moneda: string } | number };

const SIN_SERVICIO = "(sin servicio)";

const rechazo = (campo: string, mensaje: string) =>
  new RechazoPorCampos({ [campo]: mensaje });

const DIA_EN_MS = 86_400_000;

/** Valida rango y que la medida y las dimensiones existan para el rol; devuelve la medida. */
export function validarResumen(
  pedido: PedidoDeResumen,
  rol: Rol,
  medidas: readonly MedidaDelDiccionario[] = MEDIDAS,
): MedidaDelDiccionario {
  const medida = medidasPara(rol, medidas).find(
    (m) => m.nombre === pedido.medida,
  );
  if (medida === undefined) {
    throw rechazo("medida", "No existe esa medida. Pedí datos.describir.");
  }
  for (const dimension of pedido.agrupar_por ?? []) {
    if (!medida.dimensiones.includes(dimension)) {
      throw rechazo(
        "agrupar_por",
        `La medida «${medida.nombre}» no se agrupa por «${dimension}».`,
      );
    }
  }
  if (medida.valor === "numero" && pedido.moneda !== undefined) {
    throw rechazo("moneda", "Esta medida no es un importe: no lleva moneda.");
  }
  const desde = Date.parse(`${pedido.desde}T00:00:00Z`);
  const hasta = Date.parse(`${pedido.hasta}T00:00:00Z`);
  if (Number.isNaN(desde) || Number.isNaN(hasta)) {
    throw rechazo("desde", "Una de las fechas no existe.");
  }
  if (hasta < desde) {
    throw rechazo("hasta", "«hasta» no puede ser anterior a «desde».");
  }
  if (hasta - desde > ANIOS_MAXIMOS * 366 * DIA_EN_MS) {
    throw rechazo("hasta", `El rango no puede pasar de ${ANIOS_MAXIMOS} años.`);
  }
  return medida;
}

function valorDeDimension(
  dimension: Dimension,
  hecho: Hecho,
  servicio: InfoDeServicio | undefined,
): string {
  switch (dimension) {
    case "mes":
      return hecho.fecha.slice(0, 7);
    case "moneda":
      return hecho.importe?.moneda ?? "";
    case "cliente":
      return servicio?.cliente ?? SIN_SERVICIO;
    case "grupo":
      return servicio === undefined
        ? SIN_SERVICIO
        : (servicio.grupo ?? "(sin grupo)");
    case "tipo_de_servicio":
      return servicio?.tipo ?? SIN_SERVICIO;
    case "responsable":
      return servicio?.responsable ?? SIN_SERVICIO;
    case "etapa":
      return servicio?.etapa ?? SIN_SERVICIO;
  }
}

function pasaFiltros(
  filtros: NonNullable<PedidoDeResumen["filtros"]>,
  servicio: InfoDeServicio | undefined,
): boolean {
  const pedidos = Object.entries(filtros).filter(([, v]) => v !== undefined);
  if (pedidos.length === 0) {
    return true;
  }
  if (servicio === undefined) {
    return false;
  }
  return (
    (filtros.cliente === undefined || servicio.clienteId === filtros.cliente) &&
    (filtros.tipo_de_servicio === undefined ||
      servicio.tipoId === filtros.tipo_de_servicio) &&
    (filtros.responsable === undefined ||
      servicio.responsableId === filtros.responsable) &&
    (filtros.etapa === undefined || servicio.etapa === filtros.etapa)
  );
}

/**
 * Filtra por rango, moneda y filtros de servicio; agrupa por las dimensiones
 * pedidas (y siempre por moneda si es un importe) y suma. Orden estable por
 * claves de agrupación.
 */
export function resumirHechos(
  hechos: readonly Hecho[],
  servicios: ReadonlyMap<string, InfoDeServicio>,
  medida: Pick<MedidaDelDiccionario, "valor">,
  pedido: Pick<
    PedidoDeResumen,
    "agrupar_por" | "desde" | "hasta" | "moneda" | "filtros"
  >,
): { filas: FilaDeResumen[]; totales: FilaDeResumen["valor"][] } {
  const dimensiones = (pedido.agrupar_por ?? []).filter(
    (d) => !(d === "moneda" && medida.valor === "importe"),
  );
  const grupos = new Map<
    string,
    {
      claves: Record<string, string>;
      importes: Importe<Moneda>[];
      cuenta: number;
    }
  >();
  for (const hecho of hechos) {
    if (hecho.fecha < pedido.desde || hecho.fecha > pedido.hasta) {
      continue;
    }
    if (
      pedido.moneda !== undefined &&
      hecho.importe !== null &&
      hecho.importe.moneda !== pedido.moneda
    ) {
      continue;
    }
    const servicio =
      hecho.servicioId === null ? undefined : servicios.get(hecho.servicioId);
    if (!pasaFiltros(pedido.filtros ?? {}, servicio)) {
      continue;
    }
    const claves: Record<string, string> = Object.fromEntries(
      dimensiones.map((d) => [d, valorDeDimension(d, hecho, servicio)]),
    );
    if (hecho.importe !== null) {
      claves.moneda = hecho.importe.moneda;
    }
    const llave = JSON.stringify(claves);
    const grupo = grupos.get(llave) ?? { claves, importes: [], cuenta: 0 };
    if (hecho.importe === null) {
      grupo.cuenta += 1;
    } else {
      grupo.importes.push(hecho.importe);
    }
    grupos.set(llave, grupo);
  }
  const ordenadas = [...grupos.entries()].sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  const filas = ordenadas.map(([, g]): FilaDeResumen => {
    const moneda = g.claves.moneda as Moneda | undefined;
    const valor =
      moneda === undefined
        ? g.cuenta
        : (() => {
            const s = sumaEn(moneda, g.importes);
            return { centavos: String(s.centavos), moneda: s.moneda };
          })();
    return { ...g.claves, valor };
  });
  const totales =
    medida.valor === "numero"
      ? [filas.reduce((s, f) => s + (f.valor as number), 0)]
      : MONEDAS.flatMap((m) => {
          const delas = ordenadas.filter(([, g]) => g.claves.moneda === m);
          if (delas.length === 0) {
            return [];
          }
          const s = sumaEn(
            m,
            delas.flatMap(([, g]) => g.importes),
          );
          return [{ centavos: String(s.centavos), moneda: s.moneda }];
        });
  return { filas, totales };
}

export const MEDIDAS_DE_IMPORTE: readonly NombreDeMedida[] = MEDIDAS.filter(
  (m) => m.valor === "importe",
).map((m) => m.nombre);
