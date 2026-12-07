import { Download } from "lucide-react";
import type { Proyeccion } from "../../dominio/proyeccion/calculo.ts";
import {
  leerProyeccion,
  MONEDA_DE_PROYECCION,
  ORIGENES,
} from "../../server/proyeccion/lectura.ts";
import { clasesDeBoton } from "../_ui/boton.tsx";
import { Enlace } from "../_ui/enlace-next.ts";
import { Marco } from "../_ui/marco.tsx";
import { Tabla } from "../_ui/tabla.tsx";
import { sesionExigida } from "../(auth)/sesion-actual.ts";
import {
  Cifra,
  diaDePantalla,
} from "../catalogo/cuentas/[id]/presentacion.tsx";
import { diaCorto, GraficoDeProyeccion } from "./presentacion.tsx";

const RUTA = "/proyeccion";

function DetalleSemanal({
  semanas,
  moneda,
}: Pick<Proyeccion, "semanas" | "moneda">) {
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h2 className="m-0 text-lg font-semibold">Detalle por semana</h2>
      {semanas.map((s) => (
        <details
          key={s.desde}
          className="min-w-0 rounded-control border border-borde bg-superficie"
        >
          <summary className="cursor-pointer px-3 py-2">
            {diaCorto(s.desde)} al {diaCorto(s.hasta)}
            <span className="ml-2 text-sm text-texto-3">
              {s.items.length}{" "}
              {s.items.length === 1 ? "movimiento" : "movimientos"}
            </span>
          </summary>
          {s.items.length === 0 ? (
            <p className="m-0 px-3 pb-3 text-sm text-texto-3">
              Sin movimientos previstos.
            </p>
          ) : (
            <Tabla
              titulo={`Movimientos del ${diaCorto(s.desde)} al ${diaCorto(s.hasta)}`}
              cabeceras={["Fecha", "Origen y contraparte", "Importe"]}
              derecha={[2]}
            >
              {s.items.map((item) => (
                <tr key={`${item.origen}:${item.id}`}>
                  <td>{diaDePantalla(item.fecha)}</td>
                  <td className="wrap-anywhere">
                    <Enlace href={item.enlace}>{item.concepto}</Enlace>
                    <div className="text-sm text-texto-3">
                      {[ORIGENES[item.origen], item.contraparte, item.marca]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </td>
                  <td className="text-right">
                    <Cifra
                      moneda={moneda}
                      centavos={
                        item.sentido === "salida"
                          ? -item.importe.centavos
                          : item.importe.centavos
                      }
                    />
                  </td>
                </tr>
              ))}
            </Tabla>
          )}
        </details>
      ))}
    </section>
  );
}

export default async function PaginaProyeccion({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { usuario } = await sesionExigida();
  const moneda = MONEDA_DE_PROYECCION.catch("ARS").parse(
    (await searchParams).moneda,
  );
  const datos = await leerProyeccion(moneda);
  const primeraNegativa = datos.semanas.find((s) => s.saldo < 0n);

  return (
    <Marco email={usuario.email} rol={usuario.rol} rutaActual={RUTA}>
      <main className="flex min-w-0 flex-col gap-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="m-0 text-2xl font-semibold">Proyección de caja</h1>
            <p className="mt-1 mb-0 text-sm text-texto-3">
              {diaDePantalla(datos.desde)} al {diaDePantalla(datos.hasta)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <nav aria-label="Moneda de la proyección" className="flex gap-1">
              {(["ARS", "USD"] as const).map((m) => (
                <Enlace
                  key={m}
                  href={`${RUTA}?moneda=${m}`}
                  aria-current={m === moneda ? "page" : undefined}
                  className={clasesDeBoton(
                    m === moneda ? "primario" : "secundario",
                  )}
                >
                  {m}
                </Enlace>
              ))}
            </nav>
            <a
              href={`${RUTA}/exportar?moneda=${moneda}`}
              className={clasesDeBoton("secundario")}
            >
              <Download aria-hidden="true" /> Exportar a Excel
            </a>
          </div>
        </header>

        <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-tarjeta border border-borde bg-superficie p-4">
          <h2 className="m-0 text-base font-semibold">Saldo de hoy</h2>
          <div className="text-right text-lg font-semibold">
            <Cifra moneda={moneda} centavos={datos.saldoHoy} />
          </div>
        </div>
        {datos.cuentasSinSaldo.map((cuenta) => (
          <p
            key={cuenta.id}
            className="m-0 rounded-control border border-borde bg-aviso-suave p-3 text-sm"
          >
            La cuenta <Enlace href={cuenta.enlace}>{cuenta.nombre}</Enlace>{" "}
            {cuenta.inicialFuturo === null
              ? "no tiene saldo inicial"
              : `tiene saldo inicial desde el ${diaDePantalla(cuenta.inicialFuturo)}`}
            : la proyección arranca sin ella.
          </p>
        ))}
        {primeraNegativa === undefined ? null : (
          <p className="m-0 rounded-control border border-peligro bg-peligro-suave p-3 text-sm text-peligro">
            En la semana del {diaCorto(primeraNegativa.desde)} el saldo queda en{" "}
            <Cifra moneda={moneda} centavos={primeraNegativa.saldo} />.
          </p>
        )}

        <section className="min-w-0 rounded-tarjeta border border-borde bg-superficie p-4">
          <GraficoDeProyeccion moneda={moneda} semanas={datos.semanas} />
        </section>
        <div className="min-w-0 [&_td]:min-w-0 [&_td]:px-2 [&_th]:px-2 [&_th]:whitespace-normal">
          <Tabla
            titulo={`Proyección semanal en ${moneda}`}
            cabeceras={[
              "Semana",
              "Entradas",
              "Salidas",
              "Neto",
              "Saldo proyectado",
            ]}
            derecha={[1, 2, 3, 4]}
          >
            {datos.semanas.map((s) => (
              <tr
                key={s.desde}
                className={s.saldo < 0n ? "bg-peligro-suave" : undefined}
              >
                <td>
                  {diaCorto(s.desde)} al {diaCorto(s.hasta)}
                </td>
                <td className="text-right">
                  <Cifra moneda={moneda} centavos={s.entradas} />
                </td>
                <td className="text-right">
                  <Cifra moneda={moneda} centavos={s.salidas} />
                </td>
                <td className="text-right">
                  <Cifra moneda={moneda} centavos={s.neto} />
                </td>
                <td
                  className={`text-right font-semibold ${s.saldo < 0n ? "text-peligro" : ""}`}
                >
                  <Cifra moneda={moneda} centavos={s.saldo} />
                </td>
              </tr>
            ))}
          </Tabla>
        </div>
        <DetalleSemanal moneda={moneda} semanas={datos.semanas} />

        {datos.sinFecha.length === 0 ? null : (
          <section>
            <h2 className="m-0 text-lg font-semibold">Hitos sin fecha</h2>
            <ul className="mt-2 flex flex-col gap-1">
              {datos.sinFecha.map((item) => (
                <li key={item.id}>
                  <Enlace href={item.enlace}>{item.concepto}</Enlace>
                  <span className="text-sm text-texto-3">
                    {" "}
                    · {item.contraparte}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {datos.sinImporte.length === 0 ? null : (
          <section>
            <h2 className="m-0 text-lg font-semibold">
              Obligaciones sin importe
            </h2>
            <ul className="mt-2 flex flex-col gap-1">
              {datos.sinImporte.map((item) => (
                <li key={item.id}>
                  <Enlace href={item.enlace}>{item.concepto}</Enlace>
                  <span className="text-sm text-texto-3">
                    {" "}
                    · {diaDePantalla(item.fecha)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </Marco>
  );
}
