export type SaldoInicial = {
  readonly fecha: string;
  readonly centavos: bigint;
};
export type Asiento = SaldoInicial & {
  readonly id: string;
  readonly cuentaId: string;
  readonly fechaParaProponer?: string;
};
export type Rango = { readonly desde: string; readonly hasta: string };

export function centavosDeCobro(cobro: {
  readonly entradaCentavos: bigint;
}): bigint {
  return cobro.entradaCentavos;
}

export function saldoAFecha(
  inicial: SaldoInicial | null,
  asientos: readonly Asiento[],
  fecha: string,
): bigint | null {
  if (inicial === null || fecha < inicial.fecha) return null;
  return asientos.reduce(
    (saldo, asiento) =>
      asiento.fecha > inicial.fecha && asiento.fecha <= fecha
        ? saldo + asiento.centavos
        : saldo,
    inicial.centavos,
  );
}

export function armarLibro<A extends Asiento>(
  inicial: SaldoInicial | null,
  asientos: readonly A[],
  rango: Rango,
) {
  let saldo = inicial?.centavos ?? 0n;
  return [...asientos]
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id.localeCompare(b.id))
    .flatMap((asiento) => {
      const conocido = inicial !== null && asiento.fecha >= inicial.fecha;
      if (inicial !== null && asiento.fecha > inicial.fecha)
        saldo += asiento.centavos;
      return asiento.fecha >= rango.desde && asiento.fecha < rango.hasta
        ? [{ ...asiento, saldo: conocido ? saldo : null }]
        : [];
    });
}
