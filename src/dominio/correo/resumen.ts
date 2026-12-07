/**
 * El resumen diario por mail (M1): lo mismo que la persona ve en su campana,
 * agrupado y escrito para un mail. Todo es puro: recibe las entradas ya leídas
 * y devuelve el asunto, el HTML y el texto plano, o `null` si no hay nada para
 * contar (en ese caso no se manda nada).
 */

export type ItemDeResumen = {
  readonly tipo: string;
  /** `aaaa-mm-dd`. */
  readonly fecha: string;
  readonly titulo: string;
  readonly importe: string | null;
  readonly vencida: boolean;
  /** Ruta de la pantalla, empezando con `/`. */
  readonly enlace: string;
};

export type Resumen = {
  readonly asunto: string;
  readonly html: string;
  readonly texto: string;
  readonly total: number;
};

export type GrupoDeResumen = {
  readonly titulo: string;
  readonly items: readonly ItemDeResumen[];
};

/** Cuántos mails por día admite el plan gratis de Resend. */
export const TOPE_DIARIO_DEL_PLAN = 100;
/** Con este número de envíos en el día el job se frena y avisa. */
export const TOPE_DIARIO_DE_SEGURIDAD = 90;

/** Cuántos mails más se pueden mandar hoy sin pasar el tope de seguridad. */
export function enviosQueQuedan(enviadosHoy: number): number {
  return Math.max(0, TOPE_DIARIO_DE_SEGURIDAD - enviadosHoy);
}

const TITULOS_DE_GRUPO = [
  "Cobros",
  "Pagos",
  "Vencimientos del servicio",
  "Recordatorios",
] as const;

function grupoDe(tipo: string): (typeof TITULOS_DE_GRUPO)[number] {
  switch (tipo) {
    case "factura":
    case "cuota":
    case "ajuste":
      return "Cobros";
    case "egreso":
      return "Pagos";
    case "recordatorio":
      return "Recordatorios";
    default:
      return "Vencimientos del servicio";
  }
}

/** Las entradas en sus cuatro grupos, lo vencido primero y después por fecha; sin grupos vacíos. */
export function agruparEntradas(
  items: readonly ItemDeResumen[],
): GrupoDeResumen[] {
  const ordenados = [...items].sort(
    (a, b) =>
      Number(b.vencida) - Number(a.vencida) || a.fecha.localeCompare(b.fecha),
  );
  return TITULOS_DE_GRUPO.map((titulo) => ({
    titulo,
    items: ordenados.filter(({ tipo }) => grupoDe(tipo) === titulo),
  })).filter(({ items: delGrupo }) => delGrupo.length > 0);
}

/** Días desde una fecha de referencia (algoritmo civil de Howard Hinnant), sin tocar el reloj. */
function numeroDeDia(texto: string): number {
  const [a = 0, m = 1, d = 1] = texto.split("-").map(Number);
  const anio = m <= 2 ? a - 1 : a;
  const era = Math.floor(anio / 400);
  const anioDeEra = anio - era * 400;
  const diaDelAnio =
    Math.floor((153 * (m > 2 ? m - 3 : m + 9) + 2) / 5) + d - 1;
  const diaDeEra =
    anioDeEra * 365 +
    Math.floor(anioDeEra / 4) -
    Math.floor(anioDeEra / 100) +
    diaDelAnio;
  return era * 146097 + diaDeEra;
}

function diasEntre(desde: string, hasta: string): number {
  return numeroDeDia(hasta) - numeroDeDia(desde);
}

/** «venció hace 3 días», «vence hoy», «vence mañana», «vence en 5 días». */
export function cuandoVence(fecha: string, hoy: string): string {
  const dias = diasEntre(hoy, fecha);
  if (dias === 0) {
    return "vence hoy";
  }
  if (dias === 1) {
    return "vence mañana";
  }
  if (dias === -1) {
    return "venció ayer";
  }
  return dias < 0 ? `venció hace ${-dias} días` : `vence en ${dias} días`;
}

export function asuntoDelResumen(total: number): string {
  return `SeisM · ${total} ${total === 1 ? "cosa" : "cosas"} para hoy`;
}

const escapar = (texto: string) =>
  texto
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const sinBarraFinal = (url: string) => url.replace(/\/+$/, "");

/**
 * Arma el resumen. `hoy` es `aaaa-mm-dd` (hora de Argentina) y `urlPublica` la
 * de la app (`APP_URL_PUBLICA`). Sin entradas devuelve `null`.
 */
export function armarResumen(
  items: readonly ItemDeResumen[],
  hoy: string,
  urlPublica: string,
): Resumen | null {
  if (items.length === 0) {
    return null;
  }
  const base = sinBarraFinal(urlPublica);
  const grupos = agruparEntradas(items);
  const linea = (item: ItemDeResumen) => {
    const importe = item.importe === null ? "" : ` · ${item.importe}`;
    return `${item.titulo}${importe} (${cuandoVence(item.fecha, hoy)})`;
  };
  const pie =
    "Lo recibís porque tenés activado el resumen diario. Podés desactivarlo en tu cuenta de SeisM.";
  const rutaDeCuenta = "/configuracion/avisos-por-mail";

  const texto = [
    asuntoDelResumen(items.length),
    ...grupos.flatMap((grupo) => [
      "",
      grupo.titulo.toUpperCase(),
      ...grupo.items.map((item) => `- ${linea(item)}\n  ${base}${item.enlace}`),
    ]),
    "",
    pie,
    `${base}${rutaDeCuenta}`,
  ].join("\n");

  const bloques = grupos
    .map(
      (grupo) =>
        `<h2 style="margin:20px 0 6px;font-size:15px;color:#1f2937">${escapar(grupo.titulo)}</h2>` +
        `<ul style="margin:0;padding:0;list-style:none">${grupo.items
          .map(
            (item) =>
              `<li style="padding:6px 0;border-bottom:1px solid #e5e7eb">` +
              `<a href="${escapar(base + item.enlace)}" style="color:#0f4c81;text-decoration:none;font-weight:600">${escapar(item.titulo)}</a>` +
              (item.importe === null
                ? ""
                : ` <span style="color:#111827">· ${escapar(item.importe)}</span>`) +
              `<br><span style="font-size:13px;color:${item.vencida ? "#b91c1c" : "#6b7280"}">${escapar(cuandoVence(item.fecha, hoy))}</span></li>`,
          )
          .join("")}</ul>`,
    )
    .join("");

  const html =
    `<!doctype html><html lang="es"><body style="margin:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif">` +
    `<div style="max-width:560px;margin:0 auto;padding:24px 16px">` +
    `<div style="background:#ffffff;border-radius:8px;padding:24px">` +
    `<img src="${escapar(`${base}/logo-seism.png`)}" alt="SeisM" height="40" style="display:block;margin-bottom:12px">` +
    `<h1 style="margin:0;font-size:20px;color:#111827">${items.length} ${items.length === 1 ? "cosa" : "cosas"} para hoy</h1>` +
    bloques +
    `<p style="margin:24px 0 0;font-size:12px;color:#6b7280">Lo recibís porque tenés activado el resumen diario. ` +
    `Podés desactivarlo <a href="${escapar(base + rutaDeCuenta)}" style="color:#6b7280">en tu cuenta de SeisM</a>.</p>` +
    `</div></div></body></html>`;

  return {
    asunto: asuntoDelResumen(items.length),
    html,
    texto,
    total: items.length,
  };
}
