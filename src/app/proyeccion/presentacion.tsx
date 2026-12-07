import type { Proyeccion } from "../../dominio/proyeccion/calculo.ts";
import { montoDe } from "../_plata/importes-escritos.ts";
import { Grafico, type Serie } from "../_ui/grafico.tsx";
import { diaDePantalla } from "../catalogo/cuentas/[id]/presentacion.tsx";

export const diaCorto = (dia: string) => diaDePantalla(dia).slice(0, 5);
const ESCALA = 1_000_000n;
const COMPACTO = new Intl.NumberFormat("es-AR", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const absoluto = (centavos: bigint) => (centavos < 0n ? -centavos : centavos);

export function GraficoDeProyeccion({
  moneda,
  semanas,
}: Pick<Proyeccion, "moneda" | "semanas">) {
  let tope = 1n;
  for (const { entradas, salidas, saldo } of semanas) {
    for (const magnitud of [entradas, salidas, absoluto(saldo)]) {
      if (magnitud > tope) tope = magnitud;
    }
  }
  const fuentes = [
    ["Entradas", "entradas", "barras"],
    ["Salidas", "salidas", "barras"],
    ["Saldo proyectado", "saldo", "lineas"],
  ] as const;
  // Visx recibe coordenadas relativas. Los textos conservan todos los centavos.
  const series: Serie[] = fuentes.map(([nombre, campo, tipo]) => ({
    nombre,
    linea: tipo === "lineas",
    puntos: semanas.map((s) => ({
      etiqueta: diaCorto(s.desde),
      valor: Number((s[campo] * ESCALA) / tope),
      texto: `${moneda} ${montoDe(s[campo])}`,
    })),
  }));
  return (
    <Grafico
      titulo={`Entradas, salidas y saldo proyectado en ${moneda}`}
      tipo="barras"
      series={series}
      formatoDeEje={(marca) => {
        const centavos = (BigInt(Math.round(marca)) * tope) / ESCALA;
        return absoluto(centavos) < 100_000n
          ? montoDe(centavos)
          : COMPACTO.format(centavos / 100n);
      }}
    />
  );
}
