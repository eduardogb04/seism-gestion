/**
 * Impuestos (B2b): los libros de IVA del mes, la posición de IVA, Ingresos
 * Brutos y las retenciones sufridas, para pasarle al contador. Solo
 * administradores. Todo en pesos.
 */

import {
  ChevronLeft,
  ChevronRight,
  FileArchive,
  FileSpreadsheet,
  FileText,
} from "lucide-react";
import { connection } from "next/server.js";
import { hoyISO } from "../../casos-uso/compartido/hoy.ts";
import { nombreDelPeriodo } from "../../casos-uso/compartido/para-pantallas.ts";
import { ultimoCierre } from "../../server/cierre-de-mes.ts";
import { leerCruce } from "../../server/impuestos/cruce-arca.ts";
import { desplazarMes, leerImpuestosDelMes } from "../../server/impuestos.ts";
import { Boton, clasesDeBoton } from "../_ui/boton.tsx";
import { Enlace } from "../_ui/enlace-next.ts";
import { ErrorEnPantalla } from "../_ui/error-en-pantalla.tsx";
import { Marco } from "../_ui/marco.tsx";
import { Tarjeta } from "../_ui/tarjeta.tsx";
import { accesoDeAdministrador } from "../(auth)/sesion-actual.ts";
import { PestanaCruceArca } from "./pestana-cruce-arca.tsx";
import { PestanaResumen } from "./pestana-resumen.tsx";
import {
  PestanaIibb,
  PestanaIva,
  PestanaRetenciones,
} from "./pestanas-chicas.tsx";
import { PestanaCompras, PestanaVentas } from "./pestanas-libros.tsx";
import { esPestana, PESTANAS, rutaDe, rutaDeExporte } from "./ruta.ts";
import { VentanaDeCierre } from "./ventana-de-cierre.tsx";

type Props = {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const unico = (valor: string | string[] | undefined) =>
  typeof valor === "string" ? valor : "";

const CONTROL =
  "h-9 rounded-control border border-borde-control bg-superficie px-2 text-sm text-texto";

export default async function Impuestos({ searchParams }: Props) {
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
  const mesPedido = unico(parametros.mes);
  const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(mesPedido)
    ? mesPedido
    : desplazarMes(hoyISO().slice(0, 7), -1);
  const verPedido = unico(parametros.ver);
  const ver = esPestana(verPedido) ? verPedido : "resumen";
  const [datos, cierre, cruce] = await Promise.all([
    leerImpuestosDelMes(mes),
    ultimoCierre(mes),
    ver === "arca" ? leerCruce(mes) : null,
  ]);

  return (
    <Marco email={email} rol={rol} rutaActual="/impuestos">
      <main className="flex flex-col gap-5">
        <header className="aparece flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="m-0 text-[24px] leading-8 font-semibold tracking-tight">
              Impuestos
            </h1>
            <p className="m-0 mt-1 text-texto-2">
              Libros de IVA, posición, Ingresos Brutos y retenciones de{" "}
              {nombreDelPeriodo(mes)}, en pesos.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Enlace
              href={`/impuestos/obligaciones?anio=${mes.slice(0, 4)}`}
              className={clasesDeBoton("secundario")}
            >
              Obligaciones fiscales
            </Enlace>
            <Enlace
              href={`${rutaDe(mes, ver)}&cerrar=1`}
              scroll={false}
              className={clasesDeBoton("primario")}
            >
              Cerrar mes
            </Enlace>
            <a
              href={rutaDeExporte(mes, "excel")}
              download
              className={clasesDeBoton("secundario")}
            >
              <FileSpreadsheet aria-hidden="true" />
              Excel para el contador
            </a>
            <a
              href={rutaDeExporte(mes, "libro-iva")}
              download
              className={clasesDeBoton("secundario")}
            >
              <FileText aria-hidden="true" />
              Libro IVA Digital
            </a>
            <a
              href={rutaDeExporte(mes, "zip")}
              download
              className={clasesDeBoton("secundario")}
            >
              <FileArchive aria-hidden="true" />
              ZIP del mes
            </a>
          </div>
        </header>
        <p className="m-0 -mt-3 text-xs text-texto-3">
          Libro IVA Digital: archivo para que el contador lo importe en el Libro
          IVA Digital; validalo con él la primera vez.
        </p>

        {cierre === null ? null : (
          <section className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-tarjeta border border-borde bg-superficie p-3 text-sm">
            <span role={parametros.cerrado === "1" ? "status" : undefined}>
              Cerrado el{" "}
              {new Intl.DateTimeFormat("es-AR", {
                timeZone: "America/Argentina/Buenos_Aires",
                dateStyle: "short",
                timeStyle: "short",
              }).format(cierre.cerradoEn)}{" "}
              por {cierre.cerradoPor.nombre ?? cierre.cerradoPor.email}
            </span>
            <span className="text-texto-3">
              Faltantes: {cierre.cantidadFaltantes}
            </span>
            <a
              href={`/documentos/${cierre.documentoId}`}
              className={clasesDeBoton("secundario")}
            >
              Descargar último paquete
            </a>
            {cierre.soloLibros ? (
              <p className="m-0 w-full text-texto-3">
                Los adjuntos superan 200 MB. El paquete contiene enlaces a los
                comprobantes.
              </p>
            ) : null}
          </section>
        )}

        <nav className="flex flex-wrap items-center gap-2" aria-label="Mes">
          <Enlace
            href={rutaDe(desplazarMes(mes, -1), ver)}
            aria-label="Mes anterior"
            className={clasesDeBoton("fantasma")}
          >
            <ChevronLeft aria-hidden="true" />
          </Enlace>
          <form method="get" className="flex items-center gap-2">
            <input type="hidden" name="ver" value={ver} />
            <input
              type="month"
              name="mes"
              defaultValue={mes}
              aria-label="Mes"
              className={CONTROL}
            />
            <Boton type="submit" variante="secundario">
              Ir
            </Boton>
          </form>
          <Enlace
            href={rutaDe(desplazarMes(mes, 1), ver)}
            aria-label="Mes siguiente"
            className={clasesDeBoton("fantasma")}
          >
            <ChevronRight aria-hidden="true" />
          </Enlace>
        </nav>

        <nav className="flex flex-wrap gap-1" aria-label="Pestañas">
          {PESTANAS.map(([clave, texto]) => (
            <Enlace
              key={clave}
              href={rutaDe(mes, clave)}
              aria-current={clave === ver ? "page" : undefined}
              className={clasesDeBoton(clave === ver ? "primario" : "fantasma")}
            >
              {texto}
            </Enlace>
          ))}
        </nav>

        {ver === "resumen" ? <PestanaResumen datos={datos} /> : null}
        {ver === "ventas" ? <PestanaVentas datos={datos} /> : null}
        {ver === "compras" ? <PestanaCompras datos={datos} /> : null}
        {ver === "arca" ? (
          <PestanaCruceArca
            mes={mes}
            cruce={cruce}
            descartesDeVista={parametros.noEs}
          />
        ) : null}
        {ver === "iva" ? <PestanaIva datos={datos} /> : null}
        {ver === "iibb" ? <PestanaIibb datos={datos} /> : null}
        {ver === "retenciones" ? <PestanaRetenciones datos={datos} /> : null}
      </main>
      {parametros.cerrar === "1" ? (
        <VentanaDeCierre datos={datos} ver={ver} />
      ) : null}
    </Marco>
  );
}
