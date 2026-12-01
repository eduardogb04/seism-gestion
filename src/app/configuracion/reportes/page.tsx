/**
 * Reportes (R16): lo que contaron quienes usan el sistema. Solo
 * administradores, sin contador ni aviso: se revisa entrando. Lista filtrable
 * por estado (por defecto, lo pendiente: Nuevo y Visto), tipo y persona; abrir
 * uno (`?ver=<id>`) lo muestra en una ventana lateral y, si era «Nuevo», lo
 * pasa a «Visto».
 */

import { connection } from "next/server.js";
import {
  ESTADOS,
  type EstadoDeReporte,
  ETIQUETA_DE_ESTADO,
  ETIQUETA_DE_TIPO,
  ETIQUETA_DE_URGENCIA,
  esEstado,
  esTipo,
  TIPOS,
  type TipoDeReporte,
} from "../../../casos-uso/reportes/reportes.ts";
import {
  abrirReporte,
  listarTodos,
  personasQueReportaron,
  type ReporteLeido,
} from "../../../server/reportes.ts";
import { cn } from "../../_ui/cn.ts";
import { Enlace } from "../../_ui/enlace-next.ts";
import { ErrorEnPantalla } from "../../_ui/error-en-pantalla.tsx";
import { Marco } from "../../_ui/marco.tsx";
import { Tarjeta } from "../../_ui/tarjeta.tsx";
import { accesoDeAdministrador } from "../../(auth)/sesion-actual.ts";
import {
  ChipDeEstado,
  fechaYHora,
  primerasPalabras,
} from "../../reportes/piezas.tsx";
import { VentanaDeReporteAdmin } from "./ventana-de-reporte-admin.tsx";

const LISTA = "/configuracion/reportes";
const PENDIENTES: readonly EstadoDeReporte[] = ["nuevo", "visto"];

type Props = {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type Filtros = {
  readonly estado: string;
  readonly tipo: string;
  readonly persona: string;
};

const texto = (v: string | string[] | undefined): string | undefined =>
  typeof v === "string" ? v : undefined;

function enlaceCon(actual: Filtros, cambio: Partial<Filtros>): string {
  const quedan = { ...actual, ...cambio };
  const consulta = new URLSearchParams();
  for (const [clave, valor] of Object.entries(quedan)) {
    if (valor !== "") {
      consulta.set(clave, valor);
    }
  }
  const cadena = consulta.toString();
  return cadena === "" ? LISTA : `${LISTA}?${cadena}`;
}

function Filtro({
  titulo,
  opciones,
  elegida,
}: {
  readonly titulo: string;
  readonly opciones: readonly {
    readonly texto: string;
    readonly valor: string;
    readonly href: string;
  }[];
  readonly elegida: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-xs font-medium text-texto-3">{titulo}</span>
      {opciones.map(({ texto: t, valor, href }) => (
        <Enlace
          key={valor}
          href={href}
          scroll={false}
          aria-current={valor === elegida ? "true" : undefined}
          className={cn(
            "presionable inline-flex h-8 items-center rounded-full border px-3 text-[13px] no-underline pointer-coarse:h-10",
            valor === elegida
              ? "border-acento bg-acento-suave font-medium text-acento"
              : "border-borde-control bg-superficie text-texto-2 hover:bg-superficie-2",
          )}
        >
          {t}
        </Enlace>
      ))}
    </div>
  );
}

function Fila({
  reporte,
  volver,
}: {
  readonly reporte: ReporteLeido;
  readonly volver: string;
}) {
  const href = `${volver}${volver.includes("?") ? "&" : "?"}ver=${reporte.id}`;
  return (
    <li>
      <Enlace
        href={href}
        scroll={false}
        className="flex flex-col gap-1 px-4 py-3 text-texto no-underline hover:bg-superficie-2"
      >
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <ChipDeEstado estado={reporte.estado} />
          <span className="text-[13px] font-medium">
            {ETIQUETA_DE_TIPO[reporte.tipo]}
          </span>
          {reporte.urgencia === "frena" ? (
            <span className="text-xs font-medium text-peligro">
              {ETIQUETA_DE_URGENCIA.frena}
            </span>
          ) : null}
          <span className="text-[13px] text-texto-3">
            {reporte.persona} · {fechaYHora(reporte.creadoEn)}
          </span>
        </span>
        <span className="truncate">{primerasPalabras(reporte.texto)}</span>
        <span className="truncate text-[13px] text-texto-3">
          {reporte.tituloPantalla || reporte.ruta}
        </span>
      </Enlace>
    </li>
  );
}

export default async function Reportes({ searchParams }: Props) {
  await connection();
  const acceso = await accesoDeAdministrador();
  if (acceso.tipo === "prohibido") {
    return (
      <Tarjeta>
        <h1>Reportes</h1>
        <ErrorEnPantalla error={acceso.error} />
      </Tarjeta>
    );
  }
  const { email, rol } = acceso.sesion.usuario;
  const params = await searchParams;
  const estadoPedido = texto(params.estado) ?? "";
  const tipoPedido = texto(params.tipo) ?? "";
  const personaPedida = texto(params.persona) ?? "";
  const estados: readonly EstadoDeReporte[] =
    estadoPedido === "todos"
      ? []
      : esEstado(estadoPedido)
        ? [estadoPedido]
        : PENDIENTES;
  const tipo: TipoDeReporte | null = esTipo(tipoPedido) ? tipoPedido : null;
  const idAbierto = texto(params.ver);
  // Abrir uno nuevo lo pasa a visto: antes de armar la lista, para que ya salga así.
  const abierto =
    idAbierto === undefined
      ? null
      : await abrirReporte(acceso.actor, idAbierto);
  const [reportes, personas] = await Promise.all([
    listarTodos({
      estados,
      tipo,
      usuarioId: personaPedida === "" ? null : personaPedida,
    }),
    personasQueReportaron(),
  ]);
  const actual: Filtros = {
    estado:
      estadoPedido === "todos" || esEstado(estadoPedido) ? estadoPedido : "",
    tipo: tipo ?? "",
    persona: personaPedida,
  };
  const volver = enlaceCon(actual, {});
  return (
    <Marco email={email} rol={rol} rutaActual={LISTA}>
      <main className="flex flex-col gap-5">
        <header className="aparece">
          <h1 className="m-0 text-[24px] leading-8 font-semibold tracking-tight">
            Reportes
          </h1>
          <p className="m-0 mt-1 text-texto-2">
            Problemas, sugerencias y dudas que contó la gente desde el sistema.
            Los descartados se borran a los 45 días.
          </p>
        </header>
        <div className="flex flex-col gap-2">
          <Filtro
            titulo="Estado"
            elegida={actual.estado}
            opciones={[
              {
                texto: "Pendientes",
                valor: "",
                href: enlaceCon(actual, { estado: "" }),
              },
              ...ESTADOS.map((e) => ({
                texto: ETIQUETA_DE_ESTADO[e],
                valor: e,
                href: enlaceCon(actual, { estado: e }),
              })),
              {
                texto: "Todos",
                valor: "todos",
                href: enlaceCon(actual, { estado: "todos" }),
              },
            ]}
          />
          <Filtro
            titulo="Tipo"
            elegida={actual.tipo}
            opciones={[
              {
                texto: "Todos",
                valor: "",
                href: enlaceCon(actual, { tipo: "" }),
              },
              ...TIPOS.map((t) => ({
                texto: ETIQUETA_DE_TIPO[t],
                valor: t,
                href: enlaceCon(actual, { tipo: t }),
              })),
            ]}
          />
          {personas.length > 1 ? (
            <Filtro
              titulo="Persona"
              elegida={actual.persona}
              opciones={[
                {
                  texto: "Todas",
                  valor: "",
                  href: enlaceCon(actual, { persona: "" }),
                },
                ...personas.map(({ id, nombre }) => ({
                  texto: nombre,
                  valor: id,
                  href: enlaceCon(actual, { persona: id }),
                })),
              ]}
            />
          ) : null}
        </div>
        {reportes.length === 0 ? (
          <p className="m-0 rounded-tarjeta border border-borde bg-superficie p-6 text-center text-texto-2 shadow-tarjeta">
            No hay reportes con estos filtros.
          </p>
        ) : (
          <ul className="m-0 list-none divide-y divide-borde overflow-hidden rounded-tarjeta border border-borde bg-superficie p-0 shadow-tarjeta">
            {reportes.map((reporte) => (
              <Fila key={reporte.id} reporte={reporte} volver={volver} />
            ))}
          </ul>
        )}
      </main>
      {abierto === null ? null : (
        <VentanaDeReporteAdmin
          key={abierto.id}
          reporte={abierto}
          rutaAlCerrar={volver}
        />
      )}
    </Marco>
  );
}
