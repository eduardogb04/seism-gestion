import {
  crearImporte,
  redondearMitadLejosDelCero,
} from "../compartido/importe.ts";
import { erroresDeDesglose, type FilaDeDesglose } from "../egresos/desglose.ts";

export const REGLAS_GASTOS_BANCARIOS = [
  {
    clase: "impuesto_ley_25413",
    patrones: [
      /25413/,
      /25\.413/,
      /DEB\/CRED/,
      /DEBITOS Y CREDITOS/,
      /IMP\.? ?DEB/,
      /IMP\.? ?CRED/,
      /IMPUESTO CHEQUE/,
    ],
  },
  { clase: "sellos", patrones: [/SELLOS/] },
  {
    clase: "percepcion_iibb",
    patrones: [/SIRCREB/, /ING\.? ?BRUTOS/, /INGRESOS BRUTOS/, /\bIIBB\b/],
  },
  {
    clase: "percepcion_iva",
    patrones: [/PERCEPCION IVA/, /PERC\.? ?IVA/, /R\.?G\.? ?2408/],
  },
  { clase: "iva", patrones: [/\bIVA\b/] },
  {
    clase: "comision",
    patrones: [
      /COMISION/,
      /\bCOM\./,
      /MANTENIMIENTO/,
      /\bMANT\./,
      /\bCARGO/,
      /PAQUETE/,
      /SERVICIO DE CUENTA/,
      /\bGASTOS?\b/,
    ],
  },
] as const satisfies readonly { clase: string; patrones: RegExp[] }[];

export type ClaseGastoBancario =
  (typeof REGLAS_GASTOS_BANCARIOS)[number]["clase"];

export function clasificarGastoBancario(
  descripcion: string,
): ClaseGastoBancario | null {
  const texto = descripcion
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase();
  return (
    REGLAS_GASTOS_BANCARIOS.find(({ patrones }) =>
      patrones.some((patron) => patron.test(texto)),
    )?.clase ?? null
  );
}

export type LineaParaGasto = {
  readonly id: string;
  readonly fecha: string;
  readonly descripcion: string;
  readonly importeCentavos: bigint;
};

type GastoPorDia = { fecha: string; centavos: bigint; idsLineas: string[] };

export type GastoPropuesto = {
  readonly lineas: LineaParaGasto[];
  readonly porDia: GastoPorDia[];
  readonly desglose: FilaDeDesglose[];
  readonly total: bigint;
};

export type PropuestaGastos = {
  readonly resumen: GastoPropuesto | { error: string } | null;
  readonly impuestos: GastoPropuesto | null;
  readonly noReconocidas: LineaParaGasto[];
};

function agrupar(
  lineas: LineaParaGasto[],
  filas: FilaDeDesglose[],
): GastoPropuesto {
  const dias = new Map<string, GastoPorDia>();
  let total = 0n;
  for (const { id, fecha, importeCentavos } of lineas) {
    const dia = dias.get(fecha) ?? { fecha, centavos: 0n, idsLineas: [] };
    dia.centavos -= importeCentavos;
    dia.idsLineas.push(id);
    dias.set(fecha, dia);
    total -= importeCentavos;
  }
  return {
    lineas,
    porDia: [...dias.values()].sort((a, b) => a.fecha.localeCompare(b.fecha)),
    total,
    desglose: filas.filter(({ centavos }) => centavos > 0n),
  };
}

function armarResumen(
  lineas: LineaParaGasto[],
  sumas: ReadonlyMap<ClaseGastoBancario, bigint>,
): PropuestaGastos["resumen"] {
  if (lineas.length === 0) return null;
  const comisiones = sumas.get("comision") ?? 0n;
  const iva = sumas.get("iva") ?? 0n;
  const esperado = redondearMitadLejosDelCero(comisiones * 21n, 100n);
  const diferencia = iva - esperado;
  let neto = 0n;
  if (iva > 0n) {
    neto =
      diferencia >= -100n && diferencia <= 100n
        ? comisiones
        : redondearMitadLejosDelCero(iva * 100n, 21n);
  }
  if (neto > comisiones) {
    return { error: "El IVA de las comisiones no cierra: cargalo a mano." };
  }
  const resumen = agrupar(lineas, [
    { concepto: "neto_21", jurisdiccion: null, centavos: neto },
    { concepto: "iva_21", jurisdiccion: null, centavos: iva },
    { concepto: "no_gravado", jurisdiccion: null, centavos: comisiones - neto },
    {
      concepto: "percepcion_iva",
      jurisdiccion: null,
      centavos: sumas.get("percepcion_iva") ?? 0n,
    },
    {
      concepto: "percepcion_iibb",
      jurisdiccion: "SIRCREB",
      centavos: sumas.get("percepcion_iibb") ?? 0n,
    },
  ]);
  const [error] = erroresDeDesglose(
    crearImporte(resumen.total, "ARS"),
    resumen.desglose,
  );
  return error === undefined ? resumen : { error };
}

export function proponerGastosDelMes(
  lineas: readonly LineaParaGasto[],
): PropuestaGastos {
  const resumen: LineaParaGasto[] = [];
  const impuestos: LineaParaGasto[] = [];
  const noReconocidas: LineaParaGasto[] = [];
  const sumas = new Map<ClaseGastoBancario, bigint>();
  for (const linea of lineas) {
    if (linea.importeCentavos >= 0n) continue;
    const clase = clasificarGastoBancario(linea.descripcion);
    if (clase === null) {
      noReconocidas.push(linea);
      continue;
    }
    sumas.set(clase, (sumas.get(clase) ?? 0n) - linea.importeCentavos);
    (clase === "impuesto_ley_25413" || clase === "sellos"
      ? impuestos
      : resumen
    ).push(linea);
  }
  return {
    resumen: armarResumen(resumen, sumas),
    impuestos:
      impuestos.length === 0
        ? null
        : agrupar(impuestos, [
            {
              concepto: "impuesto_ley_25413",
              jurisdiccion: null,
              centavos: sumas.get("impuesto_ley_25413") ?? 0n,
            },
            {
              concepto: "otros",
              jurisdiccion: null,
              centavos: sumas.get("sellos") ?? 0n,
            },
          ]),
    noReconocidas,
  };
}
