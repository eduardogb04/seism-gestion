/**
 * Lo que muestra y cambia Configuración → IA (A1): el modelo que lee
 * comprobantes, el tope mensual, el gasto del mes y las últimas lecturas. Solo
 * administradores (lo exige la página y la acción antes de llegar acá).
 */
import { parsearUsd } from "../../dominio/compartido/micro-usd.ts";
import { cuitValido } from "../../dominio/ia/qr-arca.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";

const MODELO_VALIDO = /^[a-z0-9][a-z0-9._:/~-]{2,79}$/i;
/** El CUIT de SeisM: con él la lectura avisa si un comprobante no está a su nombre. */
const CLAVE_CUIT = "empresa.cuit";

export type LecturaReciente = {
  readonly id: string;
  readonly en: Date;
  readonly persona: string;
  readonly perfil: string;
  readonly modelo: string;
  readonly costoUsd: string;
  readonly valida: boolean;
};

export async function datosDelPanel() {
  const prisma = armado().prisma;
  const [gasto, modelo, modeloAsistente, cuit, filas, conversaciones] =
    await Promise.all([
      armado().ia.gastoDelMes(),
      prisma.configuracion.findUnique({
        where: { clave: "ia.modelo.lectura" },
      }),
      prisma.configuracion.findUnique({
        where: { clave: "ia.modelo.asistente" },
      }),
      prisma.configuracion.findUnique({ where: { clave: CLAVE_CUIT } }),
      prisma.usoIa.findMany({
        orderBy: { en: "desc" },
        take: 20,
      }),
      conversacionesRecientes(),
    ]);
  const ids = [
    ...new Set(
      filas.flatMap(({ pedidoPor }) => (pedidoPor === null ? [] : [pedidoPor])),
    ),
  ];
  const personas = new Map(
    (
      await prisma.usuario.findMany({
        where: { id: { in: ids } },
        select: { id: true, nombre: true, email: true },
      })
    ).map(({ id, nombre, email }) => [id, nombre ?? email]),
  );
  const lecturas: LecturaReciente[] = filas.map((fila) => ({
    id: fila.id,
    en: fila.en,
    persona:
      fila.pedidoPor === null ? "—" : (personas.get(fila.pedidoPor) ?? "—"),
    perfil: fila.perfil,
    modelo: fila.modelo,
    costoUsd: fila.costoUsd.toFixed(6),
    valida: fila.propuestaValida,
  }));
  return {
    gasto,
    modeloDeLectura: modelo?.valor ?? "",
    modeloDelAsistente: modeloAsistente?.valor ?? "",
    conversaciones,
    cuitPropio: cuit?.valor ?? "",
    lecturas,
    disponible: armado().ia.disponible,
  };
}

/** Guarda el modelo y el tope; devuelve lo que hay que corregir, o `null` si quedó guardado. */
export async function guardarConfiguracionIa(
  usuarioId: string,
  modelo: string,
  modeloAsistente: string,
  tope: string,
  cuit: string,
): Promise<string | null> {
  const cuitLimpio = cuit.replace(/\D/g, "");
  if (cuitLimpio !== "" && !cuitValido(cuitLimpio)) {
    return "El CUIT de SeisM no es válido: son 11 números y el último es el dígito verificador.";
  }
  const modeloLimpio = modelo.trim();
  const asistenteLimpio = modeloAsistente.trim();
  if (
    !MODELO_VALIDO.test(modeloLimpio) ||
    !MODELO_VALIDO.test(asistenteLimpio)
  ) {
    return "El modelo se escribe como en OpenRouter, por ejemplo google/gemini-2.5-flash-lite.";
  }
  const topeEscrito = tope.trim().replace(",", ".");
  const topeLeido = parsearUsd(topeEscrito);
  if (
    !topeLeido.ok ||
    topeLeido.valor <= 0n ||
    topeLeido.valor > 1_000_000_000n
  ) {
    return "El tope es un monto en dólares mayor que cero y hasta 1.000, por ejemplo 2.00.";
  }
  const prisma = armado().prisma;
  for (const [clave, valor] of [
    ["ia.modelo.lectura", modeloLimpio],
    ["ia.modelo.asistente", asistenteLimpio],
    ["ia.tope_mensual_usd", topeEscrito],
    [CLAVE_CUIT, cuitLimpio],
  ] as const) {
    await prisma.configuracion.upsert({
      where: { clave },
      create: { clave, valor, actualizadoPor: usuarioId },
      update: { valor, actualizadoPor: usuarioId },
    });
  }
  return null;
}

export type ConversacionReciente = {
  readonly id: string;
  readonly persona: string;
  readonly en: Date;
  readonly mensajes: number;
  readonly herramientas: readonly string[];
  readonly confirmo: readonly string[];
};

/** Las últimas conversaciones del asistente: quién, cuándo, qué herramientas usó y qué confirmó. */
async function conversacionesRecientes(): Promise<ConversacionReciente[]> {
  const prisma = armado().prisma;
  const filas = await prisma.asistenteMensaje.findMany({
    orderBy: { creadoEn: "desc" },
    take: 400,
  });
  const grupos = new Map<string, typeof filas>();
  for (const fila of filas) {
    grupos.set(fila.conversacionId, [
      ...(grupos.get(fila.conversacionId) ?? []),
      fila,
    ]);
  }
  const personas = new Map(
    (
      await prisma.usuario.findMany({
        where: { id: { in: [...new Set(filas.map((f) => f.usuarioId))] } },
        select: { id: true, nombre: true, email: true },
      })
    ).map(({ id, nombre, email }) => [id, nombre ?? email]),
  );
  const objeto = (v: unknown): Record<string, unknown> =>
    typeof v === "object" && v !== null && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : {};
  return [...grupos.entries()].slice(0, 15).map(([id, mensajes]) => {
    const herramientas = new Set<string>();
    const confirmo: string[] = [];
    for (const m of mensajes) {
      const c = objeto(m.contenido);
      if (m.rol === "herramienta" && typeof c.nombre === "string") {
        herramientas.add(c.nombre);
      }
      const conf = objeto(c.confirmacion);
      if (typeof conf.accion === "string") {
        confirmo.push(
          conf.ok === true ? conf.accion : `${conf.accion} (falló)`,
        );
      }
    }
    const primero = mensajes[0];
    return {
      id,
      persona:
        primero === undefined ? "—" : (personas.get(primero.usuarioId) ?? "—"),
      en: primero?.creadoEn ?? new Date(0),
      mensajes: mensajes.filter((m) => m.rol === "persona").length,
      herramientas: [...herramientas],
      confirmo,
    };
  });
}

/** Para qué se usó la IA, en castellano (los perfiles de `uso_ia`). */
const TAREAS: Readonly<Record<string, string>> = {
  "lectura-comprobante": "Lectura de facturas",
  "lectura-retencion": "Lectura de certificados",
  "lectura-cotizacion": "Lectura de cotizaciones",
  asistente: "Asistente (chat)",
};

export type FilaDeGasto = {
  readonly nombre: string;
  readonly usd: number;
  readonly usos: number;
};

export type ResumenDeGasto = {
  /** Lo gastado este mes y el tope, en dólares. */
  readonly gastadoUsd: number;
  readonly topeUsd: number;
  /** De 0 a 100 (o más, si se pasó). */
  readonly porcentaje: number;
  readonly porTarea: readonly FilaDeGasto[];
  readonly porPersona: readonly FilaDeGasto[];
  /** Los últimos 6 meses, del más viejo al actual (`AAAA-MM`). */
  readonly porMes: readonly FilaDeGasto[];
};

/**
 * El gasto de IA para el panel: avance del mes contra el tope, por tarea, por
 * persona y los últimos 6 meses. Es el costo que informa OpenRouter en cada
 * llamada (`uso_ia`), no la factura del proveedor (esa se carga como egreso).
 */
export async function resumenDeGasto(): Promise<ResumenDeGasto> {
  const prisma = armado().prisma;
  const ahora = new Date();
  // Mes en hora de Argentina.
  const [anio = 0, mes = 1] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
  })
    .format(ahora)
    .split("-")
    .map(Number);
  const inicioDe = (desplazamiento: number) =>
    new Date(Date.UTC(anio, mes - 1 + desplazamiento, 1, 3));
  const desde6 = inicioDe(-5);
  const desdeMes = inicioDe(0);
  const filas = await prisma.usoIa.findMany({
    where: { en: { gte: desde6 } },
    select: { en: true, perfil: true, pedidoPor: true, costoUsd: true },
  });
  const tope = await prisma.configuracion.findUnique({
    where: { clave: "ia.tope_mensual_usd" },
  });
  const topeUsd = Number(tope?.valor ?? "0") || 0;
  const sumar = (
    mapa: Map<string, { usd: number; usos: number }>,
    clave: string,
    usd: number,
  ) => {
    const previo = mapa.get(clave) ?? { usd: 0, usos: 0 };
    mapa.set(clave, { usd: previo.usd + usd, usos: previo.usos + 1 });
  };
  const porTarea = new Map<string, { usd: number; usos: number }>();
  const porPersona = new Map<string, { usd: number; usos: number }>();
  const porMes = new Map<string, { usd: number; usos: number }>();
  for (let i = -5; i <= 0; i += 1) {
    porMes.set(etiquetaDeMes(inicioDe(i)), { usd: 0, usos: 0 });
  }
  let gastadoUsd = 0;
  for (const fila of filas) {
    const usd = Number(fila.costoUsd);
    sumar(porMes, etiquetaDeMes(fila.en), usd);
    if (fila.en >= desdeMes) {
      gastadoUsd += usd;
      sumar(porTarea, TAREAS[fila.perfil] ?? fila.perfil, usd);
      sumar(porPersona, fila.pedidoPor ?? "—", usd);
    }
  }
  const nombres = new Map(
    (
      await prisma.usuario.findMany({
        where: { id: { in: [...porPersona.keys()].filter((k) => k !== "—") } },
        select: { id: true, nombre: true, email: true },
      })
    ).map(({ id, nombre, email }) => [id, nombre ?? email]),
  );
  const ordenadas = (mapa: Map<string, { usd: number; usos: number }>) =>
    [...mapa.entries()]
      .map(([nombre, v]) => ({ nombre, ...v }))
      .sort((a, b) => b.usd - a.usd);
  return {
    gastadoUsd,
    topeUsd,
    porcentaje: topeUsd > 0 ? (gastadoUsd / topeUsd) * 100 : 0,
    porTarea: ordenadas(porTarea),
    porPersona: ordenadas(porPersona).map((f) => ({
      ...f,
      nombre: f.nombre === "—" ? "Sin persona" : (nombres.get(f.nombre) ?? "—"),
    })),
    porMes: [...porMes.entries()].map(([nombre, v]) => ({ nombre, ...v })),
  };
}

/** `AAAA-MM` de un instante, en hora de Argentina. */
function etiquetaDeMes(fecha: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
  }).format(fecha);
}
