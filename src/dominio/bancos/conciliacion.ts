import { diferenciaEnDias, parsearISO } from "../compartido/reloj.ts";
import type { Asiento } from "./libro.ts";

export function proponerConciliaciones(
  lineas: readonly Asiento[],
  registros: readonly Asiento[],
) {
  const clave = (a: Asiento) => `${a.cuentaId}:${a.centavos}`;
  const porImporte = new Map<string, Asiento[]>();
  for (const registro of registros) {
    const grupo = porImporte.get(clave(registro)) ?? [];
    grupo.push(registro);
    porImporte.set(clave(registro), grupo);
  }
  const fecha = (a: Asiento) => parsearISO(`${a.fecha}T00:00:00.000`);
  const candidatosPorRegistro = new Map<string, number>();
  const pares = lineas.map((linea) => {
    const dia = fecha(linea);
    const candidatos = (porImporte.get(clave(linea)) ?? []).filter(
      (registro) => {
        const otro = fecha(registro);
        return (
          dia.ok &&
          otro.ok &&
          Math.abs(diferenciaEnDias(dia.fechaHora, otro.fechaHora)) <= 5
        );
      },
    );
    for (const candidato of candidatos) {
      candidatosPorRegistro.set(
        candidato.id,
        (candidatosPorRegistro.get(candidato.id) ?? 0) + 1,
      );
    }
    return { linea, candidatos };
  });
  return pares.flatMap(({ linea, candidatos: [primero, ...resto] }) =>
    primero !== undefined &&
    resto.length === 0 &&
    candidatosPorRegistro.get(primero.id) === 1
      ? [{ lineaId: linea.id, registroId: primero.id }]
      : [],
  );
}

export function grupoValido(
  cuentaId: string,
  lineas: readonly Asiento[],
  registros: readonly Asiento[],
): boolean {
  const valido = (grupo: readonly Asiento[]) =>
    grupo.length > 0 &&
    grupo.every((a) => a.cuentaId === cuentaId) &&
    new Set(grupo.map((a) => a.id)).size === grupo.length;
  const sumar = (grupo: readonly Asiento[]) =>
    grupo.reduce((total, { centavos }) => total + centavos, 0n);
  return (
    valido(lineas) && valido(registros) && sumar(lineas) === sumar(registros)
  );
}
