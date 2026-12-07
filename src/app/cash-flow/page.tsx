import { leerCashFlow } from "../../server/bancos/cash-flow.ts";
import { periodoDePantalla } from "../../server/periodo.ts";
import { clasesDeBoton } from "../_ui/boton.tsx";
import { Enlace } from "../_ui/enlace-next.ts";
import { FiltroDePeriodo } from "../_ui/filtro-de-periodo.tsx";
import { Grafico } from "../_ui/grafico.tsx";
import { Marco } from "../_ui/marco.tsx";
import { Tabla } from "../_ui/tabla.tsx";
import { sesionExigida } from "../(auth)/sesion-actual.ts";
import { Cifra } from "../catalogo/cuentas/[id]/presentacion.tsx";

type Props = {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
};
type Bloque = Awaited<ReturnType<typeof leerCashFlow>>[number];
type Fila = Bloque["total"];

function GraficoSemanal({
  moneda,
  semanas,
}: Pick<Bloque, "moneda" | "semanas">) {
  const puntos = (campo: "entradas" | "salidas" | "saldo") =>
    semanas.flatMap((semana) => {
      const centavos = semana[campo];
      if (centavos === null) return [];
      return [
        {
          etiqueta: semana.cierre.slice(2).split("-").reverse().join("/"),
          valor: Number(centavos) / 100,
        },
      ];
    });
  const saldo = puntos("saldo");
  return (
    <Grafico
      tipo="barras"
      titulo={`Cash flow semanal en ${moneda} (fecha de cierre de cada semana)`}
      anchoMinimo={100 + semanas.length * 64}
      series={[
        { nombre: "Entradas", puntos: puntos("entradas") },
        { nombre: "Salidas", puntos: puntos("salidas") },
        ...(saldo.length > 0
          ? [{ nombre: "Saldo total", puntos: saldo, linea: true }]
          : []),
      ]}
    />
  );
}

function CuatroCifras({
  fila,
  moneda,
}: {
  readonly fila: Fila;
  readonly moneda: string;
}) {
  const columnas = [
    ["Saldo inicial", fila.inicial],
    ["Entradas", fila.entradas],
    ["Salidas", fila.salidas],
    ["Saldo final", fila.final],
  ] as const;
  return (
    <>
      <td className="text-right lg:hidden">
        <dl className="m-0 grid gap-1 text-xs">
          {columnas.map(([etiqueta, valor]) => (
            <div key={etiqueta}>
              <dt className="text-texto-3">{etiqueta}</dt>
              <dd className="m-0">
                <Cifra moneda={moneda} centavos={valor} />
              </dd>
            </div>
          ))}
        </dl>
      </td>
      {columnas.map(([etiqueta, valor]) => (
        <td key={etiqueta} className="hidden text-right lg:table-cell">
          <Cifra moneda={moneda} centavos={valor} />
        </td>
      ))}
    </>
  );
}

function Categorias({
  titulo,
  filas,
  moneda,
  entrada,
}: {
  readonly titulo: string;
  readonly filas: Bloque["clientes"];
  readonly moneda: string;
  readonly entrada?: boolean;
}) {
  if (filas.length === 0) return null;
  const cabeceras =
    entrada === undefined
      ? ["Clase", "Entradas", "Salidas"]
      : [entrada ? "Cliente" : "Centro de costo", "Importe"];
  return (
    <section className="min-w-0 [&_td]:min-w-0 [&_td]:px-2 [&_th]:px-2">
      <h3 className="mb-2 text-sm font-semibold">{titulo}</h3>
      <Tabla titulo={titulo} cabeceras={cabeceras} derecha={[1, 2]}>
        {filas.map(({ categoria, entradas, salidas }) => (
          <tr key={categoria}>
            <td className="wrap-anywhere">{categoria}</td>
            <td className="text-right">
              <Cifra
                moneda={moneda}
                centavos={entrada === false ? salidas : entradas}
              />
            </td>
            {entrada === undefined ? (
              <td className="text-right">
                <Cifra moneda={moneda} centavos={salidas} />
              </td>
            ) : null}
          </tr>
        ))}
      </Tabla>
    </section>
  );
}

export default async function CashFlow({ searchParams }: Props) {
  const { usuario } = await sesionExigida();
  const periodo = periodoDePantalla(await searchParams, "este-mes");
  const bloques = await leerCashFlow(periodo.rango);
  return (
    <Marco email={usuario.email} rol={usuario.rol} rutaActual="/cash-flow">
      <main className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="m-0 text-2xl font-semibold">Cash flow</h1>
          <a
            href={`/cash-flow/exportar?desde=${periodo.periodo.desde}&hasta=${periodo.periodo.hasta}`}
            className={clasesDeBoton("secundario")}
            download
          >
            Excel
          </a>
        </div>
        <FiltroDePeriodo hoy={periodo.hoy} periodo={periodo.periodo} />
        <p className="m-0 text-sm text-texto-3">
          El total de cada moneda compensa las transferencias cuyas dos puntas
          caen dentro del período.
        </p>
        {bloques.map(
          ({
            moneda,
            filas,
            total,
            clientes,
            centros,
            movimientos,
            semanas,
          }) => (
            <section key={moneda} className="flex min-w-0 flex-col gap-3">
              <h2 className="m-0 text-lg font-semibold">
                {moneda === "ARS" ? "Pesos (ARS)" : "Dólares (USD)"}
              </h2>
              {semanas.length > 0 ? (
                <GraficoSemanal moneda={moneda} semanas={semanas} />
              ) : null}
              {filas.length === 0 ? (
                <p className="m-0 text-sm text-texto-3">
                  No hay cuentas en esta moneda.
                </p>
              ) : (
                <div className="[&_td]:min-w-0 [&_td]:px-2 [&_th]:px-2 [&_th:nth-child(2)]:lg:hidden">
                  <Tabla
                    titulo={`Cash flow en ${moneda}`}
                    cabeceras={[
                      "Cuenta",
                      "Período",
                      "Saldo inicial",
                      "Entradas",
                      "Salidas",
                      "Saldo final",
                    ]}
                    derecha={[1, 2, 3, 4, 5]}
                    ocultas={[2, 3, 4, 5]}
                  >
                    {filas.map((fila) => (
                      <tr key={fila.id}>
                        <td className="wrap-anywhere">
                          <Enlace
                            href={`/catalogo/cuentas/${fila.id}?desde=${periodo.periodo.desde}&hasta=${periodo.periodo.hasta}`}
                          >
                            {fila.nombre}
                          </Enlace>
                        </td>
                        <CuatroCifras fila={fila} moneda={moneda} />
                      </tr>
                    ))}
                    <tr className="font-semibold">
                      <td>Total {moneda}</td>
                      <CuatroCifras fila={total} moneda={moneda} />
                    </tr>
                  </Tabla>
                </div>
              )}
              <div className="grid min-w-0 gap-4 xl:grid-cols-3">
                <Categorias
                  titulo="Entradas por cliente"
                  filas={clientes}
                  moneda={moneda}
                  entrada
                />
                <Categorias
                  titulo="Salidas por centro de costo"
                  filas={centros}
                  moneda={moneda}
                  entrada={false}
                />
                <Categorias
                  titulo="Movimientos de cuenta"
                  filas={movimientos}
                  moneda={moneda}
                />
              </div>
            </section>
          ),
        )}
      </main>
    </Marco>
  );
}
