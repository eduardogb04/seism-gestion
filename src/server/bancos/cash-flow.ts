import {
  actividad,
  resumirSemanas,
  sumarSaldos,
} from "../../dominio/bancos/cash-flow.ts";
import { type Rango, saldoAFecha } from "../../dominio/bancos/libro.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import { diaAnterior } from "./comun.ts";
import {
  inicialDe,
  type RegistroBancario,
  registrosBancarios,
} from "./lecturas.ts";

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
    const historias = cuentas
      .filter((c) => c.moneda === moneda)
      .map((cuenta) => ({
        cuenta,
        inicial: inicialDe(cuenta),
        asientos: (porCuenta.get(cuenta.id) ?? []).filter(
          (r) => r.moneda === moneda,
        ),
      }));
    const filas = historias.map(({ cuenta, inicial, asientos }) => ({
      id: cuenta.id,
      nombre: cuenta.nombre,
      inicial: saldoAFecha(inicial, asientos, apertura),
      final: saldoAFecha(inicial, asientos, cierre),
      ...actividad(asientos.filter((r) => r.fecha >= rango.desde)),
    }));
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
    return {
      moneda,
      filas,
      total: {
        inicial: sumarSaldos(filas.map((f) => f.inicial)),
        final: sumarSaldos(filas.map((f) => f.final)),
        ...actividad(netas),
      },
      clientes: porCategoria(netas.filter((r) => r.clase === "cobro")),
      centros: porCategoria(netas.filter((r) => r.clase === "pago")),
      movimientos: porCategoria(
        delPeriodo.filter((r) => r.clase !== "cobro" && r.clase !== "pago"),
      ),
      semanas:
        filas.length === 0 ? [] : resumirSemanas(rango, netas, historias),
    };
  });
}
