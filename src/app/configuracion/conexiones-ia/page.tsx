/**
 * Mis conexiones de IA (O5): las aplicaciones de IA que la persona conectó al
 * sistema por OAuth (Claude, por ejemplo), cuándo y cuándo las usó por última
 * vez, con «Desconectar». Los administradores ven además las de todos.
 */

import { connection } from "next/server.js";
import { haceCuanto } from "../../../casos-uso/salud/hace-cuanto.ts";
import { estadoDeSuscripcion } from "../../../server/calendario-suscripcion.ts";
import {
  type ConexionDeIa,
  conexionesVigentes,
} from "../../../server/mcp/almacen.ts";
import { recursoDe } from "../../../server/mcp/oauth.ts";
import { urlPublica } from "../../../server/mcp/url-publica.ts";
import { Marco } from "../../_ui/marco.tsx";
import { sesionExigida } from "../../(auth)/sesion-actual.ts";
import { CopiarUrl } from "./copiar-url.tsx";
import { Desconectar } from "./desconectar.tsx";
import { SuscripcionDelCalendario } from "./suscripcion-del-calendario.tsx";

const RUTA = "/configuracion/conexiones-ia";

function Lista({
  conexiones,
  conUsuario,
  ahora,
}: {
  readonly conexiones: readonly ConexionDeIa[];
  readonly conUsuario: boolean;
  readonly ahora: number;
}) {
  if (conexiones.length === 0) {
    return (
      <p className="m-0 rounded-tarjeta border border-borde bg-superficie p-4 text-texto-2 shadow-tarjeta">
        {conUsuario
          ? "Nadie conectó una IA todavía."
          : "No tenés ninguna IA conectada."}
      </p>
    );
  }
  return (
    <ul className="m-0 list-none divide-y divide-borde rounded-tarjeta border border-borde bg-superficie p-0 shadow-tarjeta">
      {conexiones.map((c) => (
        <li
          key={`${c.usuarioId}-${c.clienteId}`}
          className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3"
        >
          <div className="min-w-0 flex-1">
            <p className="m-0 truncate font-medium">{c.cliente}</p>
            <p className="m-0 truncate text-[13px] text-texto-3">
              {conUsuario ? `${c.usuario} · ` : ""}
              conectada {haceCuanto(ahora - c.conectadoEn.getTime())} · último
              uso{" "}
              {c.ultimoUso === null
                ? "nunca"
                : haceCuanto(ahora - c.ultimoUso.getTime())}
            </p>
          </div>
          <Desconectar
            usuarioId={c.usuarioId}
            clienteId={c.clienteId}
            nombre={c.cliente}
          />
        </li>
      ))}
    </ul>
  );
}

export default async function ConexionesDeIa() {
  await connection();
  const { usuario } = await sesionExigida();
  const ahora = new Date();
  const esAdmin = usuario.rol === "administrador";
  const [mias, todas, suscripcion] = await Promise.all([
    conexionesVigentes(String(usuario.id), ahora),
    esAdmin ? conexionesVigentes(null, ahora) : Promise.resolve([]),
    estadoDeSuscripcion(String(usuario.id)),
  ]);
  return (
    <Marco email={usuario.email} rol={usuario.rol} rutaActual={RUTA}>
      <main className="flex flex-col gap-5">
        <header className="aparece min-w-0">
          <h1 className="m-0 text-[24px] leading-8 font-semibold tracking-tight">
            Mis conexiones de IA
          </h1>
          <p className="m-0 mt-1 text-texto-2">
            Una IA conectada puede hacer lo mismo que vos en el sistema, con tus
            permisos. Para conectarla, pegá esta dirección en su configuración
            de conectores.
          </p>
        </header>
        <CopiarUrl url={recursoDe(urlPublica())} />
        <Lista conexiones={mias} conUsuario={false} ahora={ahora.getTime()} />
        <section className="flex flex-col gap-3">
          <header>
            <h2 className="m-0 text-lg font-semibold">
              Tu calendario en Google, Outlook o el celular
            </h2>
            <p className="m-0 mt-1 text-texto-2">
              Un enlace propio que muestra ahí tus vencimientos y recordatorios,
              sin importes, y se actualiza solo.
            </p>
          </header>
          {suscripcion.activa ? (
            <p className="m-0 text-[13px] text-texto-3">
              Enlace activo
              {suscripcion.creadaEn === null
                ? ""
                : ` desde ${haceCuanto(ahora.getTime() - new Date(suscripcion.creadaEn).getTime())}`}
              {" · último uso "}
              {suscripcion.ultimoUso === null
                ? "nunca"
                : haceCuanto(
                    ahora.getTime() - new Date(suscripcion.ultimoUso).getTime(),
                  )}
            </p>
          ) : null}
          <SuscripcionDelCalendario activa={suscripcion.activa} />
          <ol className="m-0 list-decimal pl-5 text-[13px] text-texto-2">
            <li>Generá el enlace y copialo.</li>
            <li>
              En Google Calendar: «Otros calendarios» → «Desde URL», y pegalo.
            </li>
            <li>
              Listo: aparece como un calendario más. Google lo vuelve a leer
              cada tanto, así que los cambios pueden tardar unas horas.
            </li>
          </ol>
        </section>
        {esAdmin ? (
          <section className="flex flex-col gap-3">
            <h2 className="m-0 text-lg font-semibold">Todas las conexiones</h2>
            <Lista conexiones={todas} conUsuario ahora={ahora.getTime()} />
          </section>
        ) : null}
      </main>
    </Marco>
  );
}
