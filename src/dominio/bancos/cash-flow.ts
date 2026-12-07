import {
  diferenciaEnDias,
  formatearISO,
  parsearISO,
  sumarDias,
} from "../compartido/reloj.ts";
import {
  type Asiento,
  type Rango,
  type SaldoInicial,
  saldoAFecha,
} from "./libro.ts";

export function actividad(asientos: readonly Pick<Asiento, "centavos">[]) {
  let entradas = 0n;
  let salidas = 0n;
  for (const { centavos } of asientos) {
    if (centavos > 0n) entradas += centavos;
    else salidas -= centavos;
  }
  return { entradas, salidas };
}

export function sumarSaldos(saldos: readonly (bigint | null)[]): bigint | null {
  let total = 0n;
  for (const saldo of saldos) {
    if (saldo === null) return null;
    total += saldo;
  }
  return total;
}

type Semana = ReturnType<typeof actividad> & {
  readonly desde: string;
  readonly cierre: string;
  readonly saldo: bigint | null;
};

/** Tramos de siete días desde el inicio del período, con el último recortado. */
export function resumirSemanas(
  rango: Rango,
  asientosNetos: readonly Asiento[],
  cuentas: readonly {
    readonly inicial: SaldoInicial | null;
    readonly asientos: readonly Asiento[];
  }[],
): Semana[] {
  const inicio = parsearISO(`${rango.desde}T00:00:00.000`);
  const fin = parsearISO(`${rango.hasta}T00:00:00.000`);
  if (!inicio.ok || !fin.ok) return [];

  const semanas: Semana[] = [];
  let inicioDeSemana = inicio.fechaHora;
  let diasRestantes = diferenciaEnDias(fin.fechaHora, inicioDeSemana);
  while (diasRestantes > 0) {
    const dias = Math.min(7, diasRestantes);
    const siguiente = sumarDias(inicioDeSemana, dias);
    const desde = formatearISO(inicioDeSemana).slice(0, 10);
    const hasta = formatearISO(siguiente).slice(0, 10);
    const cierre = formatearISO(sumarDias(siguiente, -1)).slice(0, 10);
    semanas.push({
      desde,
      cierre,
      ...actividad(
        asientosNetos.filter((a) => a.fecha >= desde && a.fecha < hasta),
      ),
      saldo: sumarSaldos(
        cuentas.map(({ inicial, asientos }) =>
          saldoAFecha(inicial, asientos, cierre),
        ),
      ),
    });
    inicioDeSemana = siguiente;
    diasRestantes -= dias;
  }
  return semanas;
}
