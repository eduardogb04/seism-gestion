/**
 * Configuración → IA (A1): el modelo que lee comprobantes, el tope mensual, lo
 * gastado en el mes y las últimas 20 lecturas (quién, qué perfil, qué modelo,
 * cuánto costó y si la respuesta pasó la validación). Solo administradores.
 */

import { connection } from "next/server.js";
import { datosDelPanel } from "../../../server/ia/panel.ts";
import { Boton } from "../../_ui/boton.tsx";
import { CampoTexto } from "../../_ui/campo-texto.tsx";
import { ErrorEnPantalla } from "../../_ui/error-en-pantalla.tsx";
import { Marco } from "../../_ui/marco.tsx";
import { Tarjeta } from "../../_ui/tarjeta.tsx";
import { accesoDeAdministrador } from "../../(auth)/sesion-actual.ts";
import { guardarIa } from "./acciones.ts";

const RUTA = "/configuracion/ia";

const fechaYHora = (fecha: Date) =>
  fecha.toLocaleString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

export default async function ConfiguracionIa({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const acceso = await accesoDeAdministrador();
  if (acceso.tipo === "prohibido") {
    return (
      <Tarjeta>
        <h1>IA</h1>
        <ErrorEnPantalla error={acceso.error} />
      </Tarjeta>
    );
  }
  const { email, rol } = acceso.sesion.usuario;
  const params = await searchParams;
  const error = typeof params.error === "string" ? params.error : undefined;
  const guardado = params.guardado === "1";
  const {
    gasto,
    modeloDeLectura,
    modeloDelAsistente,
    conversaciones,
    cuitPropio,
    lecturas,
    disponible,
  } = await datosDelPanel();
  return (
    <Marco email={email} rol={rol} rutaActual={RUTA}>
      <main className="flex flex-col gap-5">
        <header className="aparece">
          <h1 className="m-0 text-[24px] leading-8 font-semibold tracking-tight">
            IA
          </h1>
          <p className="m-0 mt-1 text-texto-2">
            Lectura de comprobantes y certificados desde foto o PDF. La IA
            propone, una persona revisa y guarda.{" "}
            {disponible ? "" : "Hoy está apagada en este entorno."}
          </p>
        </header>
        <section className="grid gap-5 md:grid-cols-2">
          <div className="rounded-tarjeta border border-borde bg-superficie p-5 shadow-tarjeta">
            <form action={guardarIa} className="flex flex-col gap-4">
              <CampoTexto
                etiqueta="Modelo para leer comprobantes (OpenRouter)"
                name="modelo"
                defaultValue={modeloDeLectura}
                required
                error={error}
              />
              <CampoTexto
                etiqueta="Modelo del asistente del chat (OpenRouter)"
                name="modeloAsistente"
                defaultValue={modeloDelAsistente}
                required
              />
              <CampoTexto
                etiqueta="Tope mensual de gasto (USD)"
                name="tope"
                inputMode="decimal"
                defaultValue={gasto.topeUsd}
                required
              />
              <CampoTexto
                etiqueta="CUIT de SeisM (avisa si un comprobante no está a su nombre)"
                name="cuit"
                inputMode="numeric"
                defaultValue={cuitPropio}
              />
              <div className="flex items-center gap-3">
                <Boton variante="primario" type="submit">
                  Guardar
                </Boton>
                {guardado ? (
                  <span role="status" className="text-[13px] text-texto-2">
                    Listo, quedó guardado.
                  </span>
                ) : null}
              </div>
            </form>
          </div>
          <div
            className="flex flex-col gap-1 rounded-tarjeta border border-borde bg-superficie p-5 shadow-tarjeta"
            data-gasto-del-mes
          >
            <span className="text-[13px] text-texto-3">
              Gasto de {gasto.mes}
            </span>
            <span className="cifras text-2xl font-semibold">
              USD {gasto.gastadoUsd}
            </span>
            <span className="text-[13px] text-texto-3">
              de USD {gasto.topeUsd} de tope. Al llegar al tope la lectura se
              frena hasta el mes siguiente o hasta que lo subas.
            </span>
          </div>
        </section>
        <section>
          <h2 className="mb-2 text-lg font-semibold">Últimas lecturas</h2>
          {lecturas.length === 0 ? (
            <p className="m-0 rounded-tarjeta border border-borde bg-superficie p-6 text-center text-texto-2 shadow-tarjeta">
              Todavía no se leyó ningún documento.
            </p>
          ) : (
            <ul className="m-0 list-none divide-y divide-borde overflow-hidden rounded-tarjeta border border-borde bg-superficie p-0 shadow-tarjeta">
              {lecturas.map((lectura) => (
                <li
                  key={lectura.id}
                  className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3"
                >
                  <span className="cifras text-[13px] text-texto-3">
                    {fechaYHora(lectura.en)}
                  </span>
                  <span className="font-medium">{lectura.persona}</span>
                  <span className="text-[13px] text-texto-2">
                    {lectura.perfil}
                  </span>
                  <span className="truncate text-[13px] text-texto-3">
                    {lectura.modelo}
                  </span>
                  <span className="cifras ml-auto text-[13px]">
                    USD {lectura.costoUsd}
                  </span>
                  <span
                    className={
                      lectura.valida
                        ? "text-xs text-texto-2"
                        : "text-xs font-medium text-peligro"
                    }
                  >
                    {lectura.valida ? "Validó" : "No validó"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <h2 className="mb-2 text-lg font-semibold">
            Últimas conversaciones del asistente
          </h2>
          {conversaciones.length === 0 ? (
            <p className="m-0 rounded-tarjeta border border-borde bg-superficie p-6 text-center text-texto-2 shadow-tarjeta">
              Todavía nadie usó el asistente.
            </p>
          ) : (
            <ul
              className="m-0 list-none divide-y divide-borde overflow-hidden rounded-tarjeta border border-borde bg-superficie p-0 shadow-tarjeta"
              data-conversaciones-del-asistente
            >
              {conversaciones.map((c) => (
                <li
                  key={c.id}
                  className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3"
                >
                  <span className="cifras text-[13px] text-texto-3">
                    {fechaYHora(c.en)}
                  </span>
                  <span className="font-medium">{c.persona}</span>
                  <span className="text-[13px] text-texto-2">
                    {c.mensajes} {c.mensajes === 1 ? "mensaje" : "mensajes"}
                  </span>
                  <span className="text-[13px] text-texto-3">
                    {c.herramientas.length === 0
                      ? "sin herramientas"
                      : c.herramientas.join(", ")}
                  </span>
                  <span className="ml-auto text-[13px]">
                    {c.confirmo.length === 0
                      ? "no confirmó nada"
                      : `confirmó: ${c.confirmo.join(", ")}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </Marco>
  );
}
