import { type Rango, saldoAFecha } from "../../dominio/bancos/libro.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import { diaAnterior } from "./comun.ts";
import {
  inicialDe,
  type RegistroBancario,
  registrosBancarios,
} from "./lecturas.ts";

function actividad(registros: readonly RegistroBancario[]) {
  let entradas = 0n;
  let salidas = 0n;
  for (const { centavos } of registros) {
    if (centavos > 0n) entradas += centavos;
    else salidas -= centavos;
  }
  return { entradas, salidas };
}

function porCategoria(registros: readonly RegistroBancario[]) {
  const categorias = agrupar(registros, (r) => r.categoria);
  return [...categorias]
    .sort(([a], [b]) => a.localeCompare(b, "es-AR"))
    .map(([categoria, filas]) => ({
      categoria,
      ...actividad(filas),
    }));
}

function agrupar(
  registros: readonly RegistroBancario[],
  clave: (r: RegistroBancario) => string,
) {
  const grupos = new Map<string, RegistroBancario[]>();
  for (const r of registros) {
    const id = clave(r);
    const grupo = grupos.get(id) ?? [];
    grupo.push(r);
    grupos.set(id, grupo);
  }
  return grupos;
}

export async function leerCashFlow(rango: Rango) {
  const prisma = armado().prisma;
  const cuentas = await prisma.cuenta.findMany({
    where: { eliminadoEn: null },
    orderBy: { nombre: "asc" },
  });
  const registros = await registrosBancarios(
    prisma,
    cuentas.map((c) => c.id),
    rango.hasta,
  );
  const porCuenta = agrupar(registros, (r) => r.cuentaId);
  const apertura = diaAnterior(rango.desde);
  const cierre = diaAnterior(rango.hasta);
  return (["ARS", "USD"] as const).map((moneda) => {
    const filas = cuentas
      .filter((c) => c.moneda === moneda)
      .map((c) => {
        const historia = (porCuenta.get(c.id) ?? []).filter(
          (r) => r.moneda === moneda,
        );
        const inicial = inicialDe(c);
        return {
          id: c.id,
          nombre: c.nombre,
          inicial: saldoAFecha(inicial, historia, apertura),
          final: saldoAFecha(inicial, historia, cierre),
          ...actividad(historia.filter((r) => r.fecha >= rango.desde)),
        };
      });
    const ids = new Set(filas.map((f) => f.id));
    const delPeriodo = registros.filter(
      (r) =>
        r.moneda === moneda && ids.has(r.cuentaId) && r.fecha >= rango.desde,
    );
    const transferencias = agrupar(
      delPeriodo.filter((r) => r.clase === "transferencia"),
      (r) => r.origenId,
    );
    // La transferencia interna se netea cuando ambas puntas entran en el mismo bloque.
    const netas = delPeriodo.filter(
      (r) =>
        transferencias.get(r.origenId)?.length !== 2 ||
        r.clase !== "transferencia",
    );
    const totalDe = (campo: "inicial" | "final") =>
      filas.some((f) => f[campo] === null)
        ? null
        : filas.reduce((suma, f) => suma + (f[campo] ?? 0n), 0n);
    return {
      moneda,
      filas,
      total: {
        inicial: totalDe("inicial"),
        final: totalDe("final"),
        ...actividad(netas),
      },
      clientes: porCategoria(netas.filter((r) => r.clase === "cobro")),
      centros: porCategoria(netas.filter((r) => r.clase === "pago")),
      movimientos: porCategoria(
        delPeriodo.filter((r) => r.clase !== "cobro" && r.clase !== "pago"),
      ),
    };
  });
}
