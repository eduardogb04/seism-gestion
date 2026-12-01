/**
 * La ficha de un camión del cliente (R11, SYSTEM_SPEC §7.2): datos, los cuatro
 * relojes de inspección (visual externa, visual interna, estanqueidad y
 * espesores) con su última fecha y cuándo vencen, «Cotizar renovación» si
 * alguno está por vencer o vencido, y el historial de inspecciones, que se
 * corrige en el lugar. HTML del servidor.
 */

import { CAMIONES } from "../../../../casos-uso/abm/camiones.ts";
import { diaConBarras } from "../../../../casos-uso/abm/definicion.ts";
import {
  type EstadoDeReloj,
  ETIQUETAS_DE_INSPECCION,
} from "../../../../casos-uso/compartido/para-pantallas.ts";
import { ROLES_QUE_ESCRIBEN_SERVICIOS } from "../../../../casos-uso/servicios/servicios.ts";
import {
  codigoDeError,
  pantallaDeCodigo,
} from "../../../../casos-uso/sesion/errores.ts";
import { armado } from "../../../../infraestructura/arranque/armado.ts";
import { Boton } from "../../../_ui/boton.tsx";
import { Enlace } from "../../../_ui/enlace-next.ts";
import { ErrorEnPantalla } from "../../../_ui/error-en-pantalla.tsx";
import { Marco } from "../../../_ui/marco.tsx";
import { sesionExigida } from "../../../(auth)/sesion-actual.ts";
import { cotizarRenovacionDeCamion, editarInspeccion } from "./acciones.ts";
import { FilaDeInspeccion } from "./fila-de-inspeccion.tsx";

type Props = {
  readonly params: Promise<{ id: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const TONO: Record<EstadoDeReloj, { texto: string; clases: string }> = {
  vigente: { texto: "Vigente", clases: "bg-exito-suave text-exito" },
  por_vencer: { texto: "Por vencer", clases: "bg-aviso-suave text-aviso" },
  vencido: { texto: "Vencido", clases: "bg-peligro-suave text-peligro" },
  sin_dato: { texto: "Sin dato", clases: "bg-superficie-3 text-texto-3" },
};

const TIPOS = {
  semi_con_cisterna: "Semi con cisterna",
  chasis: "Chasis",
  otro: "Otro",
} as const;

export default async function FichaDeUnCamion({ params, searchParams }: Props) {
  const sesion = await sesionExigida();
  const { id } = await params;
  const { error } = await searchParams;
  const { email, rol } = sesion.usuario;
  const puedeEscribir = ROLES_QUE_ESCRIBEN_SERVICIOS.includes(rol);
  let contenido: React.ReactNode;
  try {
    const ficha = await armado().inspecciones.ficha(id);
    contenido = (
      <>
        <header className="aparece flex flex-col gap-1">
          <Enlace
            href={CAMIONES.ruta}
            className="w-fit text-[13px] text-texto-2 no-underline hover:text-texto"
          >
            ← Camiones
          </Enlace>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="m-0 flex flex-wrap items-baseline gap-x-3 text-[24px] leading-8 font-semibold tracking-tight">
              <span className="cifras">{ficha.patenteTractor}</span>
              {ficha.patenteCisterna === null ? null : (
                <span className="cifras text-lg font-normal text-texto-3">
                  {ficha.patenteCisterna}
                </span>
              )}
            </h1>
            {puedeEscribir && ficha.puedeCotizar ? (
              <form action={cotizarRenovacionDeCamion.bind(null, id)}>
                <Boton variante="primario" type="submit">
                  Cotizar renovación
                </Boton>
              </form>
            ) : null}
          </div>
          <p className="m-0 flex flex-wrap gap-x-2 text-texto-2">
            <Enlace href={`/catalogo/clientes/${ficha.cliente.id}`}>
              {ficha.cliente.nombre}
            </Enlace>
            <span>
              · {TIPOS[ficha.tipo as keyof typeof TIPOS] ?? ficha.tipo}
            </span>
            <span className="cifras">
              · {ficha.capacidadLitros.toLocaleString("es-AR")} litros
            </span>
          </p>
        </header>

        {typeof error === "string" ? (
          <ErrorEnPantalla error={pantallaDeCodigo(error)} />
        ) : null}

        <section
          aria-label="Relojes de inspección"
          className="aparece grid grid-cols-1 gap-4 [--orden:1] sm:grid-cols-2 xl:grid-cols-4"
        >
          {ficha.relojes.map((reloj) => {
            const tono = TONO[reloj.estado];
            return (
              <article
                key={reloj.tipo}
                data-reloj={reloj.tipo}
                data-estado={reloj.estado}
                className="flex min-w-0 flex-col rounded-tarjeta border border-borde bg-superficie p-5 shadow-tarjeta"
              >
                <h3 className="m-0 text-[13px] font-medium text-texto-2">
                  {ETIQUETAS_DE_INSPECCION[reloj.tipo]}
                </h3>
                <p className="cifras mt-2 mb-0 text-[22px] leading-8 font-semibold tracking-tight">
                  {reloj.vence === null ? "—" : diaConBarras(reloj.vence)}
                </p>
                <p className="mt-0.5 mb-2 text-[13px] text-texto-3">
                  {reloj.ultima === null
                    ? "Sin inspección registrada"
                    : `Última: ${diaConBarras(reloj.ultima)}`}
                </p>
                <span
                  className={`w-fit rounded-full px-2 py-0.5 text-xs font-medium ${tono.clases}`}
                >
                  {tono.texto}
                </span>
              </article>
            );
          })}
        </section>

        <section className="aparece [--orden:2]">
          <h2 className="mt-0 mb-1 text-base font-semibold">Historial</h2>
          {ficha.inspecciones.length === 0 ? (
            <p className="m-0 text-[13px] text-texto-3">
              Todavía no hay inspecciones registradas: se cargan al finalizar un
              servicio con este camión.
            </p>
          ) : (
            <ul className="m-0 list-none p-0">
              {ficha.inspecciones.map((inspeccion) => (
                <FilaDeInspeccion
                  key={inspeccion.id}
                  titulo={ETIQUETAS_DE_INSPECCION[inspeccion.tipo]}
                  fecha={diaConBarras(inspeccion.fecha)}
                  resultado={inspeccion.resultado}
                  observaciones={inspeccion.observaciones}
                  servicio={
                    inspeccion.servicio === null ? null : (
                      <Enlace href={`/servicios/${inspeccion.servicio.id}`}>
                        {inspeccion.servicio.codigo}
                      </Enlace>
                    )
                  }
                  inicial={inspeccion.escrito}
                  editar={
                    puedeEscribir
                      ? editarInspeccion.bind(null, id, inspeccion.id)
                      : null
                  }
                />
              ))}
            </ul>
          )}
        </section>
      </>
    );
  } catch (fallo) {
    const codigo = codigoDeError(fallo);
    if (codigo === null) {
      throw fallo;
    }
    contenido = <ErrorEnPantalla error={pantallaDeCodigo(codigo)} />;
  }
  return (
    <Marco email={email} rol={rol} rutaActual={CAMIONES.ruta}>
      <main className="flex flex-col gap-5">{contenido}</main>
    </Marco>
  );
}
