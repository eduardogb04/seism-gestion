/**
 * Mis reportes (R16): lo que la persona mandó, con su estado y la respuesta
 * si la hay. Cualquier usuario con sesión; solo ve los suyos.
 */

import { connection } from "next/server.js";
import { ETIQUETA_DE_TIPO } from "../../../casos-uso/reportes/reportes.ts";
import { listarMios } from "../../../server/reportes.ts";
import { Marco } from "../../_ui/marco.tsx";
import { sesionExigida } from "../../(auth)/sesion-actual.ts";
import { ChipDeEstado, fechaYHora } from "../piezas.tsx";

export const metadata = { title: "Mis reportes" };

export default async function MisReportes() {
  await connection();
  const { usuario } = await sesionExigida();
  const reportes = await listarMios(usuario.id);
  return (
    <Marco email={usuario.email} rol={usuario.rol} rutaActual="/reportes/mios">
      <main className="flex flex-col gap-5">
        <header className="aparece">
          <h1 className="m-0 text-[24px] leading-8 font-semibold tracking-tight">
            Mis reportes
          </h1>
          <p className="m-0 mt-1 text-texto-2">
            Lo que contaste desde el sistema y cómo va. Para mandar uno nuevo,
            usá el globito con el signo de pregunta.
          </p>
        </header>
        {reportes.length === 0 ? (
          <p className="m-0 rounded-tarjeta border border-borde bg-superficie p-6 text-center text-texto-2 shadow-tarjeta">
            Todavía no mandaste ningún reporte.
          </p>
        ) : (
          <ul className="m-0 list-none divide-y divide-borde rounded-tarjeta border border-borde bg-superficie p-0 shadow-tarjeta">
            {reportes.map((r) => (
              <li key={r.id} className="flex flex-col gap-1.5 px-4 py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <ChipDeEstado estado={r.estado} />
                  <span className="text-[13px] font-medium">
                    {ETIQUETA_DE_TIPO[r.tipo]}
                  </span>
                  <span className="text-[13px] text-texto-3">
                    {fechaYHora(r.creadoEn)}
                  </span>
                </div>
                <p className="m-0 whitespace-pre-line text-texto">{r.texto}</p>
                {r.respuesta === null ? null : (
                  <p className="m-0 rounded-control bg-superficie-2 px-3 py-2 text-[13px] whitespace-pre-line text-texto-2">
                    <strong className="font-medium text-texto">
                      Respuesta:{" "}
                    </strong>
                    {r.respuesta}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </main>
    </Marco>
  );
}
