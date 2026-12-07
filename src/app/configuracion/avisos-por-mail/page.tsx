/**
 * Configuración → Avisos por mail (M1): la casilla «Recibir el resumen diario
 * por mail» de cada persona y, para los administradores, el interruptor general,
 * el mail de prueba y los últimos 30 envíos.
 */

import { connection } from "next/server.js";
import { armado } from "../../../infraestructura/arranque/armado.ts";
import {
  avisosActivos,
  preferenciaDeResumen,
  ultimosEnvios,
} from "../../../server/correo.ts";
import { Boton } from "../../_ui/boton.tsx";
import { Marco } from "../../_ui/marco.tsx";
import { sesionExigida } from "../../(auth)/sesion-actual.ts";
import {
  guardarInterruptor,
  guardarMiResumen,
  mandarPrueba,
} from "./acciones.ts";

const RUTA = "/configuracion/avisos-por-mail";

const fechaYHora = (fecha: Date) =>
  fecha.toLocaleString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

const CAJA =
  "flex flex-col gap-3 rounded-tarjeta border border-borde bg-superficie p-5 shadow-tarjeta";

export default async function AvisosPorMail({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const sesion = await sesionExigida();
  const { email, rol, id } = sesion.usuario;
  const params = await searchParams;
  const error = typeof params.error === "string" ? params.error : undefined;
  const listo = typeof params.listo === "string" ? params.listo : undefined;
  const esAdmin = rol === "administrador";
  const [recibe, activo, envios] = await Promise.all([
    preferenciaDeResumen(id),
    esAdmin ? avisosActivos(armado().prisma) : Promise.resolve(false),
    esAdmin ? ultimosEnvios(30) : Promise.resolve([]),
  ]);
  return (
    <Marco email={email} rol={rol} rutaActual={RUTA}>
      <main className="flex flex-col gap-5">
        <header className="aparece">
          <h1 className="m-0 text-[24px] leading-8 font-semibold tracking-tight">
            Avisos por mail
          </h1>
          <p className="m-0 mt-1 text-texto-2">
            Cada día a las 8:00 llega un resumen con lo mismo que ves en la
            campana. Si no hay nada, no se manda.
          </p>
        </header>
        {error === undefined ? null : (
          <p role="alert" className="m-0 text-[13px] text-peligro">
            {error}
          </p>
        )}
        <section className={CAJA}>
          <h2 className="m-0 text-lg font-semibold">Mi resumen</h2>
          <form action={guardarMiResumen} className="flex flex-col gap-3">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="recibir" defaultChecked={recibe} />
              Recibir el resumen diario por mail
            </label>
            <div className="flex items-center gap-3">
              <Boton variante="primario" type="submit">
                Guardar
              </Boton>
              {listo === "resumen" ? (
                <span role="status" className="text-[13px] text-texto-2">
                  Listo, quedó guardado.
                </span>
              ) : null}
            </div>
          </form>
        </section>
        {esAdmin ? (
          <>
            <section className={CAJA}>
              <h2 className="m-0 text-lg font-semibold">Interruptor general</h2>
              <p className="m-0 text-[13px] text-texto-3">
                Apagado, no sale ningún mail a nadie. El plan gratis admite 100
                por día: con 90 el resumen se frena y te deja un aviso en la
                campana.
              </p>
              <form action={guardarInterruptor} className="flex flex-col gap-3">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    name="activo"
                    defaultChecked={activo}
                  />
                  Mandar el resumen diario por mail
                </label>
                <div className="flex items-center gap-3">
                  <Boton variante="primario" type="submit">
                    Guardar
                  </Boton>
                  {listo === "interruptor" ? (
                    <span role="status" className="text-[13px] text-texto-2">
                      Listo, quedó guardado.
                    </span>
                  ) : null}
                </div>
              </form>
              <form action={mandarPrueba} className="flex items-center gap-3">
                <Boton variante="secundario" type="submit">
                  Mandarme un mail de prueba
                </Boton>
                {listo === "prueba" ? (
                  <span role="status" className="text-[13px] text-texto-2">
                    Listo, el mail de prueba quedó en el registro.
                  </span>
                ) : null}
              </form>
            </section>
            <section>
              <h2 className="mb-2 text-lg font-semibold">Últimos 30 envíos</h2>
              {envios.length === 0 ? (
                <p className="m-0 rounded-tarjeta border border-borde bg-superficie p-6 text-center text-texto-2 shadow-tarjeta">
                  Todavía no se mandó ningún mail.
                </p>
              ) : (
                <ul className="m-0 list-none divide-y divide-borde overflow-hidden rounded-tarjeta border border-borde bg-superficie p-0 shadow-tarjeta">
                  {envios.map((envio) => (
                    <li
                      key={envio.id}
                      className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3"
                    >
                      <span className="cifras text-[13px] text-texto-3">
                        {fechaYHora(envio.en)}
                      </span>
                      <span className="font-medium">{envio.destinatario}</span>
                      <span className="truncate text-[13px] text-texto-2">
                        {envio.asunto}
                      </span>
                      <span
                        className={
                          envio.estado === "enviado"
                            ? "ml-auto text-xs text-texto-2"
                            : "ml-auto text-xs font-medium text-peligro"
                        }
                      >
                        {envio.estado === "enviado" ? "Enviado" : "Con error"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        ) : null}
      </main>
    </Marco>
  );
}
