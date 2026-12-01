/**
 * Reportar un problema (R16): las reglas puras. Qué tipos y estados hay, qué
 * se acepta de lo que manda el navegador y cuándo se borra un descartado.
 * Nada de acá toca la base.
 */

export const TIPOS = ["problema", "sugerencia", "duda"] as const;
export type TipoDeReporte = (typeof TIPOS)[number];

export const URGENCIAS = ["frena", "molesta"] as const;
export type Urgencia = (typeof URGENCIAS)[number];

export const ESTADOS = [
  "nuevo",
  "visto",
  "en_curso",
  "resuelto",
  "descartado",
] as const;
export type EstadoDeReporte = (typeof ESTADOS)[number];

export const ETIQUETA_DE_TIPO: Readonly<Record<TipoDeReporte, string>> = {
  problema: "Algo no anda",
  sugerencia: "Sugerencia",
  duda: "Duda",
};

export const ETIQUETA_DE_ESTADO: Readonly<Record<EstadoDeReporte, string>> = {
  nuevo: "Nuevo",
  visto: "Visto",
  en_curso: "En curso",
  resuelto: "Resuelto",
  descartado: "Descartado",
};

export const ETIQUETA_DE_URGENCIA: Readonly<Record<Urgencia, string>> = {
  frena: "Me frena",
  molesta: "Molesta pero sigo",
};

/** Cuántos reportes puede mandar una persona por hora (frena el doble clic y los abusos). */
export const LIMITE_POR_HORA = 10;
/** A los cuántos días de descartado un reporte se borra. */
export const DIAS_PARA_BORRAR_DESCARTADOS = 45;
export const LARGO_MAXIMO_DEL_TEXTO = 4000;
export const LARGO_MAXIMO_DE_LA_RESPUESTA = 4000;

const MS_POR_DIA = 24 * 60 * 60 * 1000;

export const esTipo = (valor: string): valor is TipoDeReporte =>
  (TIPOS as readonly string[]).includes(valor);
export const esUrgencia = (valor: string): valor is Urgencia =>
  (URGENCIAS as readonly string[]).includes(valor);
export const esEstado = (valor: string): valor is EstadoDeReporte =>
  (ESTADOS as readonly string[]).includes(valor);

/** Los descartados con cambio de estado anterior a esta fecha son los que se borran. */
export function corteDeDescartados(ahora: Date): Date {
  return new Date(ahora.getTime() - DIAS_PARA_BORRAR_DESCARTADOS * MS_POR_DIA);
}

/** El inicio de la ventana del límite por hora. */
export function inicioDeLaHora(ahora: Date): Date {
  return new Date(ahora.getTime() - 60 * 60 * 1000);
}

export type ErrorDelNavegador = {
  readonly mensaje: string;
  readonly donde: string;
};

/** Lo que el navegador junta solo; todo recortado, nada de datos de formularios. */
export type ContextoDelReporte = {
  readonly navegador: string;
  readonly sistema: string;
  readonly pantalla: string;
  readonly tema: string;
  readonly celular: boolean;
  readonly version: string;
  readonly errores: readonly ErrorDelNavegador[];
  readonly codigoDeError: string | null;
};

const MAXIMO_DE_ERRORES = 10;

const recortar = (valor: unknown, largo: number): string =>
  typeof valor === "string" ? valor.slice(0, largo) : "";

function comoObjeto(valor: unknown): Record<string, unknown> {
  return typeof valor === "object" && valor !== null
    ? (valor as Record<string, unknown>)
    : {};
}

/** Se queda solo con lo que se espera, del largo que se espera: lo demás se descarta. */
export function limpiarContexto(crudo: unknown): ContextoDelReporte {
  const dato = comoObjeto(crudo);
  const errores = Array.isArray(dato.errores) ? dato.errores : [];
  const codigo = recortar(dato.codigoDeError, 20);
  return {
    navegador: recortar(dato.navegador, 200),
    sistema: recortar(dato.sistema, 100),
    pantalla: recortar(dato.pantalla, 30),
    tema: recortar(dato.tema, 20),
    celular: dato.celular === true,
    version: recortar(dato.version, 60),
    errores: errores.slice(-MAXIMO_DE_ERRORES).map((error) => {
      const { mensaje, donde } = comoObjeto(error);
      return { mensaje: recortar(mensaje, 300), donde: recortar(donde, 300) };
    }),
    codigoDeError: codigo === "" ? null : codigo,
  };
}

/** La ruta de la pantalla: solo una ruta de la app, sin dominio. */
export function limpiarRuta(ruta: string): string {
  const recortada = ruta.slice(0, 500);
  return recortada.startsWith("/") && !recortada.startsWith("//")
    ? recortada
    : "/";
}
