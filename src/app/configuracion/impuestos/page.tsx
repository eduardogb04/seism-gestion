/**
 * Configuración → Impuestos (B2b): régimen de Ingresos Brutos, coeficientes y
 * alícuotas por jurisdicción y saldo a favor inicial de IVA. Solo
 * administradores. Una sola acción «Guardar».
 */

import { connection } from "next/server.js";
import { JURISDICCIONES } from "../../../casos-uso/compartido/para-pantallas.ts";
import { leerConfiguracion } from "../../../server/impuestos.ts";
import { montoDe } from "../../_plata/importes-escritos.ts";
import { Boton, clasesDeBoton } from "../../_ui/boton.tsx";
import { Enlace } from "../../_ui/enlace-next.ts";
import { ErrorEnPantalla } from "../../_ui/error-en-pantalla.tsx";
import { Marco } from "../../_ui/marco.tsx";
import { Tarjeta } from "../../_ui/tarjeta.tsx";
import { accesoDeAdministrador } from "../../(auth)/sesion-actual.ts";
import { guardarImpuestos } from "./acciones.ts";

type Props = {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const ETIQUETA = "grid gap-1 text-xs text-texto-3";
const CONTROL =
  "h-9 rounded-control border border-borde-control bg-superficie px-2 text-sm text-texto";
const SECCION =
  "flex flex-col gap-3 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta";
/** Filas en blanco para sumar jurisdicciones. */
const EXTRAS = 2;

const coeficienteEscrito = (n: number | null) =>
  n === null ? "" : (n / 10000).toFixed(4).replace(".", ",");
const alicuotaEscrita = (n: number | null) =>
  n === null ? "" : (n / 100).toFixed(2).replace(".", ",");

export default async function ConfiguracionImpuestos({ searchParams }: Props) {
  await connection();
  const acceso = await accesoDeAdministrador();
  if (acceso.tipo === "prohibido") {
    return (
      <Tarjeta>
        <h1>Impuestos</h1>
        <ErrorEnPantalla error={acceso.error} />
      </Tarjeta>
    );
  }
  const { email, rol } = acceso.sesion.usuario;
  const parametros = await searchParams;
  const error = typeof parametros.error === "string" ? parametros.error : "";
  const config = await leerConfiguracion();
  const filas = [
    ...config.jurisdicciones,
    ...Array.from({ length: EXTRAS }, () => ({
      jurisdiccion: "",
      coeficiente: null,
      alicuota: null,
    })),
  ];

  return (
    <Marco email={email} rol={rol} rutaActual="/configuracion/impuestos">
      <main className="flex flex-col gap-5">
        <header className="aparece">
          <h1 className="m-0 text-[24px] leading-8 font-semibold tracking-tight">
            Impuestos
          </h1>
          <p className="m-0 mt-1 text-texto-2">
            Lo que necesita la pantalla Impuestos: el régimen de Ingresos Brutos
            con sus coeficientes y alícuotas (los completa el contador) y el
            saldo a favor inicial de IVA.
          </p>
        </header>
        <Enlace
          href="/configuracion/impuestos/obligaciones"
          className={clasesDeBoton("secundario")}
        >
          Obligaciones
        </Enlace>
        {error === "" ? null : (
          <p role="alert" className="m-0 text-sm text-peligro">
            {error}
          </p>
        )}
        <form action={guardarImpuestos} className="flex flex-col gap-5">
          <input type="hidden" name="cantidad" value={filas.length} />
          <section className={SECCION}>
            <h2 className="m-0 text-lg font-semibold">Ingresos Brutos</h2>
            <div className="flex flex-wrap items-end gap-3">
              <label className={ETIQUETA}>
                Régimen
                <select
                  name="regimen"
                  defaultValue={config.regimen}
                  className={CONTROL}
                >
                  <option value="convenio_multilateral">
                    Convenio Multilateral
                  </option>
                  <option value="local">Local (una jurisdicción)</option>
                </select>
              </label>
              <label className={ETIQUETA}>
                Jurisdicción local (solo régimen local)
                <select
                  name="jurisdiccionLocal"
                  defaultValue={config.jurisdiccionLocal}
                  className={CONTROL}
                >
                  {JURISDICCIONES.map((j) => (
                    <option key={j.valor} value={j.valor}>
                      {j.etiqueta}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {filas.map((f, i) => (
                <li
                  // biome-ignore lint/suspicious/noArrayIndexKey: filas de un formulario, sin identidad propia
                  key={i}
                  className="flex flex-wrap items-end gap-3"
                >
                  <label className={ETIQUETA}>
                    Jurisdicción
                    <select
                      name={`jur_${i}`}
                      defaultValue={f.jurisdiccion}
                      className={CONTROL}
                    >
                      <option value="">
                        {f.jurisdiccion === "" ? "Agregar otra…" : "—"}
                      </option>
                      {JURISDICCIONES.map((j) => (
                        <option key={j.valor} value={j.valor}>
                          {j.etiqueta}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={ETIQUETA}>
                    Coeficiente (Convenio, ej. 0,5230)
                    <input
                      name={`coef_${i}`}
                      defaultValue={coeficienteEscrito(f.coeficiente)}
                      className={`${CONTROL} w-28`}
                      autoComplete="off"
                      inputMode="decimal"
                    />
                  </label>
                  <label className={ETIQUETA}>
                    Alícuota (%)
                    <input
                      name={`alic_${i}`}
                      defaultValue={alicuotaEscrita(f.alicuota)}
                      className={`${CONTROL} w-24`}
                      autoComplete="off"
                      inputMode="decimal"
                    />
                  </label>
                  {f.jurisdiccion === "" ? null : (
                    <label className="flex h-9 items-center gap-1 text-sm text-texto-2">
                      <input type="checkbox" name={`quitar_${i}`} />
                      Quitar
                    </label>
                  )}
                </li>
              ))}
            </ul>
            <p className="m-0 text-xs text-texto-3">
              Sin coeficiente y alícuota cargados no se calcula Ingresos Brutos.
              El coeficiente se actualiza una vez por año.
            </p>
          </section>

          <section className={SECCION}>
            <h2 className="m-0 text-lg font-semibold">IVA</h2>
            <div className="flex flex-wrap items-end gap-3">
              <label className={ETIQUETA}>
                Saldo a favor inicial (ARS)
                <input
                  name="saldoInicialIva"
                  defaultValue={
                    config.saldoInicialIva === 0n
                      ? ""
                      : montoDe(config.saldoInicialIva)
                  }
                  className={CONTROL}
                  autoComplete="off"
                  inputMode="decimal"
                />
              </label>
              <label className={ETIQUETA}>
                Rige desde el mes
                <input
                  type="month"
                  name="saldoDesde"
                  defaultValue={config.saldoDesde ?? ""}
                  className={CONTROL}
                />
              </label>
            </div>
            <p className="m-0 text-xs text-texto-3">
              Desde ese mes se arrastra mes a mes el saldo a favor de IVA.
            </p>
          </section>

          <div>
            <Boton type="submit" variante="primario">
              Guardar
            </Boton>
          </div>
        </form>
      </main>
    </Marco>
  );
}
