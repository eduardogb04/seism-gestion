/**
 * Sueldos (R13): el neto de cada persona y las cargas del mes, tal como los
 * liquida el contador. Solo administradores. Un borrador se edita en el lugar;
 * «Registrar» crea los egresos agregados (Sueldos y Cargas sociales).
 */

import { ChevronLeft, ChevronRight, Users } from "lucide-react";
import { connection } from "next/server.js";
import { hoyISO } from "../../casos-uso/compartido/hoy.ts";
import { nombreDelPeriodo } from "../../casos-uso/compartido/para-pantallas.ts";
import type { TipoDeLiquidacion } from "../../dominio/sueldos/egresos.ts";
import { leerLiquidacion } from "../../server/sueldos.ts";
import { montoDe } from "../_plata/importes-escritos.ts";
import { Boton, clasesDeBoton } from "../_ui/boton.tsx";
import { cn } from "../_ui/cn.ts";
import { Enlace } from "../_ui/enlace-next.ts";
import { ErrorEnPantalla } from "../_ui/error-en-pantalla.tsx";
import { Marco } from "../_ui/marco.tsx";
import { Tarjeta } from "../_ui/tarjeta.tsx";
import { accesoDeAdministrador } from "../(auth)/sesion-actual.ts";
import {
  guardarCargasDelMes,
  guardarNetoDePersona,
  liquidarElMes,
  registrarLiquidacion,
  volverALiquidacionBorrador,
} from "./acciones.ts";
import { BotonConfirmado } from "./boton-confirmado.tsx";
import { NetoEditable } from "./neto-editable.tsx";
import { rutaDe } from "./ruta.ts";

type Props = {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const unico = (valor: string | string[] | undefined) =>
  typeof valor === "string" ? valor : "";

function desplazar(periodo: string, meses: number): string {
  const [anio = 0, mes = 1] = periodo.split("-").map(Number);
  const total = anio * 12 + (mes - 1) + meses;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

const dinero = (centavos: bigint | null) =>
  centavos === null ? "—" : `ARS ${montoDe(centavos)}`;

const dmy = (dia: string | null) =>
  dia === null ? "—" : dia.split("-").reverse().join("/");

const ETIQUETA = "grid gap-1 text-xs text-texto-3";
const CONTROL =
  "h-9 rounded-control border border-borde-control bg-superficie px-2 text-sm text-texto";
const SECCION =
  "flex flex-col gap-3 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta";

export default async function Sueldos({ searchParams }: Props) {
  await connection();
  const acceso = await accesoDeAdministrador();
  if (acceso.tipo === "prohibido") {
    return (
      <Tarjeta>
        <h1>Sueldos</h1>
        <ErrorEnPantalla error={acceso.error} />
      </Tarjeta>
    );
  }
  const { email, rol } = acceso.sesion.usuario;
  const parametros = await searchParams;
  const mesPedido = unico(parametros.mes);
  const periodo = /^\d{4}-(0[1-9]|1[0-2])$/.test(mesPedido)
    ? mesPedido
    : hoyISO().slice(0, 7);
  const tipo: TipoDeLiquidacion =
    unico(parametros.tipo) === "sac" ? "sac" : "mensual";
  const error = unico(parametros.error);
  const liquidacion = await leerLiquidacion(periodo, tipo);
  const ruta = rutaDe(periodo, tipo);
  const borrador = liquidacion?.estado === "borrador";

  return (
    <Marco email={email} rol={rol} rutaActual="/sueldos">
      <main className="flex flex-col gap-5">
        <header className="aparece flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="m-0 text-[24px] leading-8 font-semibold tracking-tight">
              Sueldos
            </h1>
            <p className="m-0 mt-1 text-texto-2">
              Lo que liquida el contador: el neto de cada persona y las cargas
              del mes. Acá no se calcula nada.
            </p>
          </div>
          <Enlace
            href="/sueldos/personal"
            className={clasesDeBoton("secundario")}
          >
            <Users aria-hidden="true" />
            Padrón de personal
          </Enlace>
        </header>

        <nav className="flex flex-wrap items-center gap-2" aria-label="Mes">
          <Enlace
            href={rutaDe(desplazar(periodo, -1), tipo)}
            aria-label="Mes anterior"
            className={clasesDeBoton("fantasma")}
          >
            <ChevronLeft aria-hidden="true" />
          </Enlace>
          <form method="get" className="flex items-center gap-2">
            <input type="hidden" name="tipo" value={tipo} />
            <input
              type="month"
              name="mes"
              defaultValue={periodo}
              aria-label="Mes"
              className={CONTROL}
            />
            <Boton type="submit" variante="secundario">
              Ir
            </Boton>
          </form>
          <Enlace
            href={rutaDe(desplazar(periodo, 1), tipo)}
            aria-label="Mes siguiente"
            className={clasesDeBoton("fantasma")}
          >
            <ChevronRight aria-hidden="true" />
          </Enlace>
          <span className="ml-2 flex gap-1">
            {(["mensual", "sac"] as const).map((t) => (
              <Enlace
                key={t}
                href={rutaDe(periodo, t)}
                className={clasesDeBoton(t === tipo ? "primario" : "fantasma")}
              >
                {t === "mensual" ? "Mensual" : "SAC"}
              </Enlace>
            ))}
          </span>
        </nav>

        {error === "" ? null : (
          <p role="alert" className="m-0 text-sm text-peligro">
            {error}
          </p>
        )}

        {liquidacion === null ? (
          <section className={cn(SECCION, "items-start")}>
            <p className="m-0 text-texto-2">
              No hay liquidación de {nombreDelPeriodo(periodo)}
              {tipo === "sac" ? " (SAC)" : ""}. Se arma copiando personas y
              netos de la última registrada, para revisar.
            </p>
            <form action={liquidarElMes.bind(null, periodo, tipo)}>
              <Boton type="submit" variante="primario">
                Liquidar mes
              </Boton>
            </form>
          </section>
        ) : (
          <>
            <section className={SECCION}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="m-0 text-lg font-semibold">
                  {nombreDelPeriodo(periodo)}
                  {tipo === "sac" ? " · SAC" : ""}
                </h2>
                <span
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-xs font-medium",
                    borrador
                      ? "bg-superficie-2 text-texto-2"
                      : "bg-acento-suave text-acento",
                  )}
                >
                  {borrador ? "Borrador" : "Registrada"}
                </span>
              </div>
              {liquidacion.personas.length === 0 ? (
                <p className="m-0 text-texto-2">
                  No hay personas activas.{" "}
                  <Enlace href="/sueldos/personal?nuevo=1">
                    Cargá el padrón
                  </Enlace>
                  .
                </p>
              ) : (
                <ul className="m-0 flex list-none flex-col divide-y divide-borde p-0">
                  {liquidacion.personas.map((persona) => (
                    <li
                      key={persona.personalId}
                      className="flex flex-wrap items-center justify-between gap-2 py-1.5"
                    >
                      <span className="min-w-0">
                        <span className="font-medium">{persona.nombre}</span>
                        {persona.puesto === null ? null : (
                          <span className="ml-2 text-[13px] text-texto-3">
                            {persona.puesto}
                          </span>
                        )}
                      </span>
                      {borrador ? (
                        <NetoEditable
                          texto={dinero(persona.netoCentavos)}
                          inicial={
                            persona.netoCentavos === null ||
                            persona.netoCentavos === 0n
                              ? ""
                              : montoDe(persona.netoCentavos)
                          }
                          accion={guardarNetoDePersona.bind(
                            null,
                            liquidacion.id,
                            persona.personalId,
                            ruta,
                          )}
                        />
                      ) : (
                        <span className="cifras whitespace-nowrap">
                          {dinero(persona.netoCentavos)}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <p className="m-0 flex justify-between border-t border-borde pt-2 font-semibold">
                <span>Total de netos</span>
                <span className="cifras">
                  {dinero(liquidacion.totalNetosCentavos)}
                </span>
              </p>
            </section>

            <section className={SECCION}>
              <h2 className="m-0 text-lg font-semibold">Cargas y pago</h2>
              {borrador ? (
                <form
                  action={guardarCargasDelMes.bind(
                    null,
                    liquidacion.id,
                    periodo,
                    tipo,
                  )}
                  className="flex flex-wrap items-end gap-3"
                >
                  <label className={ETIQUETA}>
                    Cargas del mes (F.931)
                    <input
                      name="cargas"
                      defaultValue={
                        liquidacion.cargasCentavos === null
                          ? ""
                          : montoDe(liquidacion.cargasCentavos)
                      }
                      className={CONTROL}
                      autoComplete="off"
                    />
                  </label>
                  <label className={ETIQUETA}>
                    Vencimiento de las cargas
                    <input
                      type="date"
                      name="vencimientoCargas"
                      defaultValue={liquidacion.vencimientoCargas ?? ""}
                      className={CONTROL}
                    />
                  </label>
                  <label className={ETIQUETA}>
                    Fecha de pago de los sueldos
                    <input
                      type="date"
                      name="fechaPago"
                      defaultValue={liquidacion.fechaPago ?? ""}
                      className={CONTROL}
                    />
                  </label>
                  <Boton type="submit" variante="secundario">
                    Guardar
                  </Boton>
                </form>
              ) : (
                <dl className="m-0 grid gap-1 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-texto-2">Cargas del mes</dt>
                    <dd className="cifras m-0">
                      {dinero(liquidacion.cargasCentavos)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-texto-2">Vencimiento de las cargas</dt>
                    <dd className="m-0">
                      {dmy(liquidacion.vencimientoCargas)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-texto-2">Fecha de pago</dt>
                    <dd className="m-0">{dmy(liquidacion.fechaPago)}</dd>
                  </div>
                </dl>
              )}
            </section>

            <div className="flex flex-wrap items-center gap-3">
              {borrador ? (
                <BotonConfirmado
                  etiqueta="Registrar"
                  variante="primario"
                  titulo={`¿Registrar ${nombreDelPeriodo(periodo)}?`}
                  texto="Crea los egresos agregados de sueldos y cargas, sin nombres, en Egresos."
                  peligro={false}
                  accion={registrarLiquidacion.bind(
                    null,
                    liquidacion.id,
                    periodo,
                    tipo,
                  )}
                />
              ) : (
                <BotonConfirmado
                  etiqueta="Volver a borrador"
                  variante="secundario"
                  titulo="¿Volver a borrador?"
                  texto="Da de baja los egresos de esta liquidación. No se puede si ya tienen pagos."
                  accion={volverALiquidacionBorrador.bind(
                    null,
                    liquidacion.id,
                    periodo,
                    tipo,
                  )}
                />
              )}
              {liquidacion.estado === "registrada" ? (
                <Enlace href="/egresos">Ver en Egresos</Enlace>
              ) : null}
            </div>
          </>
        )}
      </main>
    </Marco>
  );
}
