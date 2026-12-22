import { esNumeroFiscal } from "../compartido/fiscal.ts";
import {
  crearImporte,
  redondearMitadLejosDelCero,
} from "../compartido/importe.ts";
import {
  diferenciaEnDias,
  esDiaValido,
  parsearISO,
} from "../compartido/reloj.ts";
import { erroresDeDesglose, type FilaDeDesglose } from "../egresos/desglose.ts";
import { aPesos, type CambioDeComprobante, soloDigitos } from "./pesos.ts";

export const CABECERAS_ARCA = [
  "Fecha",
  "Tipo",
  "Punto de Venta",
  "Número Desde",
  "Número Hasta",
  "Tipo Doc. Vendedor",
  "Nro. Doc. Vendedor",
  "Denominación Vendedor",
  "Tipo Cambio",
  "Moneda",
  "Neto Gravado",
  "No Gravado",
  "Exento",
  "IVA",
  "Total",
] as const;

export const TIPOS_ARCA = [
  ["factura_a", "1", "Factura A"],
  ["nd_a", "2", "Nota de Débito A"],
  ["nc_a", "3", "Nota de Crédito A"],
  ["factura_b", "6", "Factura B"],
  ["nd_b", "7", "Nota de Débito B"],
  ["nc_b", "8", "Nota de Crédito B"],
  ["factura_c", "11", "Factura C"],
  ["nd_c", "12", "Nota de Débito C"],
  ["nc_c", "13", "Nota de Crédito C"],
  ["liquidacion_a", "63", "Liquidación A"],
  ["tique_factura_a", "81", "Tique Factura A Controladores Fiscales"],
  ["ticket", "83", "Tique"],
] as const;

export type LineaArca = {
  fila: number;
  fecha: string;
  codigoTipo: string;
  tipo: (typeof TIPOS_ARCA)[number][0] | null;
  textoTipo: string;
  puntoVenta: number;
  numero: number;
  cuit: string;
  razonSocial: string;
  moneda: string;
  netoGravado: bigint;
  noGravado: bigint;
  exento: bigint;
  iva: bigint;
  total: bigint;
};

/** Un título de columna, para compararlo. Es corto: normalizar una celda enorme tarda con el cuadrado de su largo. */
const normalizar = (texto: string) =>
  texto
    .trim()
    .slice(0, 200)
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");

function centavosDe(texto: string): bigint | null {
  const partes = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(texto);
  if (!partes || (partes[2]?.length ?? 0) > 16) return null;
  return (
    (BigInt(partes[2] ?? "0") * 100n +
      BigInt((partes[3] ?? "").padEnd(2, "0"))) *
    (partes[1] === "-" ? -1n : 1n)
  );
}

export function leerArchivoArca(filas: string[][]): {
  cuitReceptor: string;
  lineas: LineaArca[];
  errores: string[];
} {
  const cuitReceptor = /CUIT\s+(\d{11})\b/.exec(filas[0]?.[0] ?? "")?.[1] ?? "";
  const lineas: LineaArca[] = [];
  const errores: string[] = [];
  if (!cuitReceptor)
    errores.push("El título no contiene el CUIT del receptor.");
  const indices = (filas[1] ?? []).map(normalizar);
  const columnas = new Map(
    CABECERAS_ARCA.map((nombre) => [
      nombre,
      indices.indexOf(normalizar(nombre)),
    ]),
  );
  for (const [nombre, indice] of columnas) {
    if (indice < 0) errores.push(`Falta la columna ${nombre}`);
  }
  if (errores.length) return { cuitReceptor, lineas, errores };

  for (const [i, celdas] of filas.entries()) {
    if (i < 2 || celdas.every((celda) => !celda.trim())) continue;
    const celda = (nombre: (typeof CABECERAS_ARCA)[number]) =>
      (celdas[columnas.get(nombre) ?? -1] ?? "").trim();
    const fila = i + 1;
    const fecha = celda("Fecha").replace(
      /^(\d{2})\/(\d{2})\/(\d{4})$/,
      "$3-$2-$1",
    );
    const [pv, numeracion] = [celda("Punto de Venta"), celda("Número Desde")];
    const puntoVenta = Number(pv);
    const numero = Number(numeracion);
    const total = centavosDe(celda("Total"));
    const netoGravado = centavosDe(celda("Neto Gravado") || "0");
    const noGravado = centavosDe(celda("No Gravado") || "0");
    const exento = centavosDe(celda("Exento") || "0");
    const iva = centavosDe(celda("IVA") || "0");
    if (
      fecha === celda("Fecha") ||
      !esDiaValido(fecha) ||
      !/^\d+$/.test(pv) ||
      !esNumeroFiscal(puntoVenta, 5) ||
      !/^\d+$/.test(numeracion) ||
      !esNumeroFiscal(numero, 8) ||
      total === null ||
      netoGravado === null ||
      noGravado === null ||
      exento === null ||
      iva === null
    ) {
      errores.push(`Revisá la fila ${fila}`);
      continue;
    }
    const textoTipo = celda("Tipo");
    const codigoTipo = (
      /^\d+(?=\s*-|$)/.exec(textoTipo)?.[0] ?? textoTipo
    ).replace(/^0+(?=\d)/, "");
    lineas.push({
      fila,
      fecha,
      codigoTipo,
      tipo: TIPOS_ARCA.find(([, codigo]) => codigo === codigoTipo)?.[0] ?? null,
      textoTipo,
      puntoVenta,
      numero,
      cuit: soloDigitos(celda("Nro. Doc. Vendedor")),
      razonSocial: celda("Denominación Vendedor"),
      moneda: celda("Moneda"),
      netoGravado,
      noGravado,
      exento,
      iva,
      total,
    });
  }
  return { cuitReceptor, lineas, errores };
}

export const claveDe = ({
  cuit,
  codigoTipo,
  puntoVenta,
  numero,
}: Pick<
  LineaArca,
  "cuit" | "codigoTipo" | "puntoVenta" | "numero"
>): string => {
  return [
    soloDigitos(cuit),
    codigoTipo,
    puntoParaArca(puntoVenta),
    numeroParaArca(numero),
  ].join("|");
};

const puntoParaArca = (puntoVenta: number) =>
  String(puntoVenta).padStart(5, "0");
const numeroParaArca = (numero: number) => String(numero).padStart(8, "0");

export const numeroArcaConGuion = (puntoVenta: number, numero: number) =>
  `${puntoParaArca(puntoVenta)}-${numeroParaArca(numero)}`;

const alicuotas = [
  ["neto_21", "iva_21", 210n],
  ["neto_105", "iva_105", 105n],
  ["neto_27", "iva_27", 270n],
  ["neto_5", "iva_5", 50n],
  ["neto_25", "iva_25", 25n],
] as const;

const cercaEnPesos = (uno: bigint, otro: bigint) =>
  uno - otro <= 100n && otro - uno <= 100n;

export function deducirDesglose(
  l: LineaArca,
): { ok: true; filas: FilaDeDesglose[] } | { ok: false; motivo: string } {
  const filas: FilaDeDesglose[] = [];
  if (l.tipo?.endsWith("_b") || l.tipo?.endsWith("_c"))
    return { ok: true, filas };
  const agregar = (concepto: FilaDeDesglose["concepto"], centavos: bigint) => {
    if (centavos !== 0n) filas.push({ concepto, jurisdiccion: null, centavos });
  };
  const resto = l.total - l.netoGravado - l.noGravado - l.exento - l.iva;
  const importesNoCierran = {
    ok: false,
    motivo: "Los importes no cierran con el total.",
  } as const;
  if (resto < 0n) return importesNoCierran;
  if (l.netoGravado !== 0n || l.iva !== 0n) {
    const alicuota = alicuotas.find(([, , milesimas]) =>
      cercaEnPesos(
        l.iva,
        redondearMitadLejosDelCero(l.netoGravado * milesimas, 1000n),
      ),
    );
    if (!alicuota)
      return {
        ok: false,
        motivo: "Alícuotas mezcladas: cargalo a mano con el desglose.",
      };
    agregar(alicuota[0], l.netoGravado);
    agregar(alicuota[1], l.iva);
  }
  agregar("no_gravado", l.noGravado);
  agregar("exento", l.exento);
  agregar("otros", resto);
  if (erroresDeDesglose(crearImporte(l.total, "ARS"), filas).length)
    return importesNoCierran;
  return { ok: true, filas };
}

export type EgresoParaCruce = {
  id: string;
  fecha: string;
  concepto: string;
  centroCosto: string;
  proveedorId: string | null;
  proveedor: string | null;
  cuit: string | null;
  tipo: string | null;
  puntoVenta: number | null;
  numero: number | null;
  totalCentavos: bigint | null;
  ivaCentavos: bigint | null;
};

export function claveDeEgreso(e: EgresoParaCruce): string | null {
  const codigoTipo = TIPOS_ARCA.find(([tipo]) => tipo === e.tipo)?.[1];
  if (!e.cuit || !codigoTipo || !e.puntoVenta || !e.numero) return null;
  return claveDe({
    cuit: e.cuit,
    codigoTipo,
    puntoVenta: e.puntoVenta,
    numero: e.numero,
  });
}

type Diferencia = {
  campo: "Total" | "IVA" | "Fecha";
  arca: bigint | string;
  sistema: bigint | string | null;
};
type Estado =
  | "coincide"
  | "difiere"
  | "posible"
  | "solo_arca"
  | "revisar"
  | "no_corresponde"
  | "cargado";

export type LineaCruzada = {
  linea: LineaArca;
  estado: Estado;
  motivo: string | null;
  egreso: EgresoParaCruce | null;
  diferencias: Diferencia[];
  candidatos: EgresoParaCruce[];
};

export type ResultadoCruce = {
  lineas: LineaCruzada[];
  soloSistema: { egreso: EgresoParaCruce; motivo: string }[];
};

function cercaEnDias(uno: string, otro: string) {
  const a = parsearISO(`${uno}T00:00:00.000`);
  const b = parsearISO(`${otro}T00:00:00.000`);
  return (
    a.ok && b.ok && Math.abs(diferenciaEnDias(a.fechaHora, b.fechaHora)) <= 7
  );
}

export function motivoParaRevisar(linea: LineaArca): string | null {
  if (!linea.tipo)
    return `Tipo de comprobante no reconocido: ${linea.textoTipo}`;
  if (linea.moneda !== "$") return "El comprobante no está en pesos.";
  if (linea.total <= 0n) return "El total tiene que ser mayor que cero.";
  const desglose = deducirDesglose(linea);
  return desglose.ok ? null : desglose.motivo;
}

export function cruzar(
  lineas: LineaArca[],
  egresos: EgresoParaCruce[],
  descartadas: ReadonlySet<string>,
): ResultadoCruce {
  const porClave = new Map<string, EgresoParaCruce[]>();
  const sinClave = new Map<string, EgresoParaCruce[]>();
  for (const egreso of egresos) {
    const clave = claveDeEgreso(egreso);
    const mapa = clave === null ? sinClave : porClave;
    const indice = clave ?? soloDigitos(egreso.cuit);
    const grupo = mapa.get(indice);
    if (grupo) grupo.push(egreso);
    else mapa.set(indice, [egreso]);
  }
  const usados = new Set<string>();
  const propuestos = new Set<string>();
  const cruzadas = lineas.map((linea): LineaCruzada => {
    const clave = claveDe(linea);
    const base = {
      linea,
      motivo: null,
      egreso: null,
      diferencias: [],
      candidatos: [],
    };
    if (descartadas.has(clave)) return { ...base, estado: "no_corresponde" };
    if (linea.tipo === null)
      return { ...base, estado: "revisar", motivo: motivoParaRevisar(linea) };
    const parejas = porClave.get(clave);
    const egreso =
      parejas?.find((candidato) => !usados.has(candidato.id)) ?? parejas?.[0];
    if (egreso) {
      usados.add(egreso.id);
      const diferencias: Diferencia[] = [];
      if (
        egreso.totalCentavos === null ||
        !cercaEnPesos(linea.total, egreso.totalCentavos)
      )
        diferencias.push({
          campo: "Total",
          arca: linea.total,
          sistema: egreso.totalCentavos,
        });
      if (
        egreso.ivaCentavos !== null &&
        !cercaEnPesos(linea.iva, egreso.ivaCentavos)
      )
        diferencias.push({
          campo: "IVA",
          arca: linea.iva,
          sistema: egreso.ivaCentavos,
        });
      if (linea.fecha !== egreso.fecha)
        diferencias.push({
          campo: "Fecha",
          arca: linea.fecha,
          sistema: egreso.fecha,
        });
      return {
        ...base,
        egreso,
        diferencias,
        estado: diferencias.length ? "difiere" : "coincide",
      };
    }
    const candidatos = linea.cuit
      ? (sinClave.get(linea.cuit) ?? []).filter(
          (e) =>
            e.totalCentavos !== null &&
            cercaEnPesos(e.totalCentavos, linea.total) &&
            cercaEnDias(e.fecha, linea.fecha),
        )
      : [];
    if (candidatos.length) {
      // Mientras la persona no decide, el candidato no se lista además como «solo en el sistema».
      for (const { id } of candidatos) propuestos.add(id);
      return { ...base, estado: "posible", candidatos };
    }
    const motivo = motivoParaRevisar(linea);
    return { ...base, motivo, estado: motivo ? "revisar" : "solo_arca" };
  });

  return {
    lineas: cruzadas,
    soloSistema: egresos
      .filter(({ id }) => !usados.has(id) && !propuestos.has(id))
      .map((egreso) => ({
        egreso,
        motivo:
          !egreso.tipo || !egreso.puntoVenta || !egreso.numero
            ? "Sin número fiscal"
            : !egreso.cuit
              ? "Proveedor sin CUIT"
              : egreso.tipo === "ticket"
                ? "Ticket no electrónico"
                : "No está en ARCA",
      })),
  };
}

export type EgresoParaExcel = Pick<
  EgresoParaCruce,
  "fecha" | "tipo" | "puntoVenta" | "numero" | "cuit" | "proveedor"
> & {
  moneda: string;
  cambio: CambioDeComprobante | null;
  importeCentavos: bigint;
  desglose: readonly Pick<FilaDeDesglose, "concepto" | "centavos">[];
};

const decimal = (centavos: bigint | null) => {
  if (centavos === null) return "";
  const entero = (centavos < 0n ? -centavos : centavos)
    .toString()
    .padStart(3, "0");
  return `${centavos < 0n ? "-" : ""}${entero.slice(0, -2)}.${entero.slice(-2)}`;
};

export function filaParaExcelArca(e: EgresoParaExcel): string[] {
  const tipo = TIPOS_ARCA.find(([valor]) => valor === e.tipo);
  const cuit = soloDigitos(e.cuit);
  const importe = (valor: bigint) => decimal(aPesos(valor, e.moneda, e.cambio));
  const subtotal = (concepto: string) =>
    importe(
      e.desglose
        .filter((fila) => fila.concepto.startsWith(concepto))
        .reduce((suma, fila) => suma + fila.centavos, 0n),
    );
  return [
    e.fecha.split("-").reverse().join("/"),
    tipo ? `${tipo[1]} - ${tipo[2]}` : "",
    e.puntoVenta === null ? "" : String(e.puntoVenta),
    e.numero === null ? "" : String(e.numero),
    "",
    cuit ? "CUIT" : "",
    cuit,
    e.proveedor ?? "",
    "1",
    "$",
    subtotal("neto_"),
    subtotal("no_gravado"),
    subtotal("exento"),
    subtotal("iva_"),
    importe(e.importeCentavos),
  ];
}
