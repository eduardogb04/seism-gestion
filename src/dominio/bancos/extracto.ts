import {
  esDiaValido,
  formatearISO,
  parsearISO,
  sumarDias,
} from "../compartido/reloj.ts";

type Decimal = "," | ".";
export type FilasDeArchivo = readonly (readonly string[])[];
export type Mapeo = {
  readonly saltar: number;
  readonly decimal: Decimal;
  readonly fecha: number;
  readonly descripcion: number;
  readonly importe: number | null;
  readonly debito: number | null;
  readonly credito: number | null;
  readonly saldo: number | null;
  readonly referencia: number | null;
};

export type LineaLeida = {
  readonly fila: number;
  readonly fecha: string;
  readonly descripcion: string;
  readonly centavos: bigint;
  readonly saldo: bigint | null;
  readonly referencia: string | null;
};

export const MAXIMO_CENTAVOS = 9_223_372_036_854_775_807n;

export function parsearImporteBancario(
  texto: string,
  decimal: Decimal,
): bigint | null {
  let limpio = texto.trim();
  const negativo = limpio.startsWith("-") || limpio.startsWith("(");
  if (limpio.startsWith("(") && limpio.endsWith(")"))
    limpio = limpio.slice(1, -1).trim();
  else if (/^[+-]/.test(limpio)) limpio = limpio.slice(1);
  const [entero, fraccion, ...sobran] = limpio.split(decimal);
  const miles = decimal === "," ? "." : ",";
  const grupos = entero?.split(miles) ?? [];
  const [primero = "", ...restantes] = grupos;
  const enteroValido =
    /^\d+$/.test(primero) &&
    (restantes.length === 0 ||
      (primero.length <= 3 && restantes.every((g) => /^\d{3}$/.test(g))));
  if (
    limpio.length > 32 ||
    !enteroValido ||
    sobran.length > 0 ||
    (fraccion !== undefined && !/^\d{1,2}$/.test(fraccion))
  )
    return null;
  const centavos = BigInt(grupos.join("") + (fraccion ?? "").padEnd(2, "0"));
  return centavos > MAXIMO_CENTAVOS ? null : negativo ? -centavos : centavos;
}

export function parsearFecha(texto: string): string | null {
  const limpio = texto.trim();
  const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(limpio);
  const [, dia = "", mes = "", anio] = local ?? [];
  if (anio !== undefined) {
    const iso = `${anio}-${mes.padStart(2, "0")}-${dia.padStart(2, "0")}`;
    return esDiaValido(iso) ? iso : null;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(limpio))
    return esDiaValido(limpio) ? limpio : null;
  if (!/^\d{1,7}(?:[.,]\d+)?$/.test(limpio)) return null;
  const serial = Number.parseInt(limpio, 10);
  // En el calendario 1900 de Excel, el serial 60 representa un día inexistente.
  const base = parsearISO("1899-12-31T00:00:00.000");
  if (serial < 1 || serial === 60 || serial > 2_958_465 || !base.ok)
    return null;
  return formatearISO(
    sumarDias(base.fechaHora, serial > 60 ? serial - 1 : serial),
  ).slice(0, 10);
}

function separarCsv(texto: string, separador: string): string[][] | null {
  const filas: string[][] = [];
  let fila: string[] = [];
  let valor = "";
  let entreComillas = false;
  let cerrada = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (entreComillas) {
      if (c === '"' && texto[i + 1] === '"') {
        valor += '"';
        i++;
      } else if (c === '"') {
        entreComillas = false;
        cerrada = true;
      } else {
        valor += c;
      }
    } else if (c === separador || c === "\n") {
      fila.push(valor);
      valor = "";
      cerrada = false;
      if (c === "\n") {
        filas.push(fila);
        fila = [];
      }
    } else if (c === '"' && valor === "" && !cerrada) {
      entreComillas = true;
    } else if (c === '"' || cerrada) {
      return null;
    } else {
      valor += c;
    }
  }
  if (entreComillas) return null;
  if (fila.length > 0 || valor !== "" || cerrada) filas.push([...fila, valor]);
  return filas;
}

// Un título de columna es corto. Normalizar una celda enorme llena de acentos sueltos
// tarda con el cuadrado de su largo, así que solo se mira el comienzo.
const MAX_ENCABEZADO = 200;
const MAX_COLUMNAS_TITULO = 200;

function encabezado(texto: string): string {
  const limpio = texto.trim();
  const corto =
    limpio.length > MAX_ENCABEZADO
      ? `${limpio.slice(0, MAX_ENCABEZADO)}…`
      : limpio;
  return corto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

function indice(fila: readonly string[], nombres: RegExp): number | null {
  // Con más columnas que las que admite un extracto, el archivo se rechaza igual.
  const posicion = fila
    .slice(0, MAX_COLUMNAS_TITULO)
    .findIndex((campo) => nombres.test(encabezado(campo)));
  return posicion < 0 ? null : posicion;
}

export function adivinarMapeo(filas: FilasDeArchivo, decimal: Decimal): Mapeo {
  const salto = filas
    .slice(0, 100)
    .findIndex(
      (fila) =>
        indice(fila, /^fecha\b/) !== null &&
        indice(fila, /^(concepto|descripcion|detalle)\b/) !== null,
    );
  const saltar = Math.max(0, salto);
  const fila = filas[saltar] ?? [];
  const importe = indice(fila, /^(importe|monto)( total)?$/);
  return {
    saltar,
    decimal,
    fecha: indice(fila, /^fecha\b/) ?? 0,
    descripcion: indice(fila, /^(concepto|descripcion|detalle)\b/) ?? 1,
    importe,
    debito: importe === null ? indice(fila, /^(debito[s]?|cargo[s]?)\b/) : null,
    credito:
      importe === null ? indice(fila, /^(credito[s]?|abono[s]?)\b/) : null,
    saldo: indice(fila, /^saldo\b/),
    referencia: indice(fila, /^(referencia|comprobante)\b/),
  };
}

export function leerCsv(texto: string): string[][] | null {
  const limpio = texto.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const opciones = [separarCsv(limpio, ";"), separarCsv(limpio, ",")];
  const puntuar = (filas: FilasDeArchivo) => {
    const mapeo = adivinarMapeo(filas, ".");
    const reconocida =
      mapeo.importe !== null || mapeo.debito !== null || mapeo.credito !== null;
    return (
      (reconocida ? 100 : 0) +
      filas.slice(0, 25).filter((f) => f.length > 1).length
    );
  };
  const [mejor] = opciones
    .filter((f) => f !== null)
    .sort((a, b) => puntuar(b) - puntuar(a));
  return mejor ?? null;
}

export function leerExtracto(filas: FilasDeArchivo, mapeo: Mapeo) {
  const lineas: LineaLeida[] = [];
  const errores: number[] = [];
  let saltadas = 0;
  for (const [indice, fila] of filas.entries()) {
    if (indice <= mapeo.saltar) {
      if (indice < mapeo.saltar) saltadas++;
      continue;
    }
    const campo = (i: number | null) =>
      i === null ? "" : (fila[i] ?? "").trim();
    const fecha = parsearFecha(campo(mapeo.fecha));
    if (fecha === null) {
      saltadas++;
      continue;
    }
    const importe = (i: number | null) =>
      parsearImporteBancario(campo(i), mapeo.decimal);
    const debito = campo(mapeo.debito) === "" ? 0n : importe(mapeo.debito);
    const credito = campo(mapeo.credito) === "" ? 0n : importe(mapeo.credito);
    const absoluto = (n: bigint) => (n < 0n ? -n : n);
    const centavos =
      mapeo.importe !== null
        ? importe(mapeo.importe)
        : debito === null ||
            credito === null ||
            (debito !== 0n && credito !== 0n)
          ? null
          : absoluto(credito) - absoluto(debito);
    const textoSaldo = campo(mapeo.saldo);
    const saldo = textoSaldo === "" ? null : importe(mapeo.saldo);
    const descripcion = campo(mapeo.descripcion);
    const referencia = campo(mapeo.referencia) || null;
    const numero = indice + 1;
    if (
      centavos === null ||
      centavos === 0n ||
      (textoSaldo !== "" && saldo === null) ||
      descripcion === "" ||
      descripcion.length > 2000 ||
      (referencia?.length ?? 0) > 200
    ) {
      errores.push(numero);
      continue;
    }
    lineas.push({
      fila: numero,
      fecha,
      centavos,
      descripcion,
      saldo,
      referencia,
    });
  }
  return { lineas, saltadas, errores };
}

type Huella = Pick<LineaLeida, "fecha" | "centavos" | "descripcion">;
type Repetible = Huella & Pick<LineaLeida, "referencia">;

export function huellaDe(linea: Huella): string {
  const descripcion = linea.descripcion
    .normalize("NFC")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
  return JSON.stringify([linea.fecha, String(linea.centavos), descripcion]);
}

export function posiblesRepetidas(
  nuevas: readonly Repetible[],
  anteriores: readonly Repetible[],
): boolean[] {
  const huellas = new Set<string>();
  const referencias = new Set<string>();
  const registrar = (linea: Repetible) => {
    const huella = huellaDe(linea);
    const referencia = linea.referencia?.toLowerCase().trim();
    const repetida =
      huellas.has(huella) ||
      (referencia !== undefined && referencias.has(referencia));
    huellas.add(huella);
    if (referencia) referencias.add(referencia);
    return repetida;
  };
  anteriores.forEach(registrar);
  return nuevas.map(registrar);
}
