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
  const [gasto, modelo, cuit, filas] = await Promise.all([
    armado().ia.gastoDelMes(),
    prisma.configuracion.findUnique({ where: { clave: "ia.modelo.lectura" } }),
    prisma.configuracion.findUnique({ where: { clave: CLAVE_CUIT } }),
    prisma.usoIa.findMany({
      orderBy: { en: "desc" },
      take: 20,
    }),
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
    cuitPropio: cuit?.valor ?? "",
    lecturas,
    disponible: armado().ia.disponible,
  };
}

/** Guarda el modelo y el tope; devuelve lo que hay que corregir, o `null` si quedó guardado. */
export async function guardarConfiguracionIa(
  usuarioId: string,
  modelo: string,
  tope: string,
  cuit: string,
): Promise<string | null> {
  const cuitLimpio = cuit.replace(/\D/g, "");
  if (cuitLimpio !== "" && !cuitValido(cuitLimpio)) {
    return "El CUIT de SeisM no es válido: son 11 números y el último es el dígito verificador.";
  }
  const modeloLimpio = modelo.trim();
  if (!MODELO_VALIDO.test(modeloLimpio)) {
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
