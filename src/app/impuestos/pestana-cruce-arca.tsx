import type { ReactNode } from "react";
import type { LineaArca } from "../../dominio/impuestos/cruce-arca.ts";
import type { leerCruce } from "../../server/impuestos/cruce-arca.ts";
import {
  comprobanteArca,
  prepararCompraArca,
} from "../../server/impuestos/presentacion-cruce-arca.ts";
import { Vacio } from "../_plata/piezas.tsx";
import { clasesDeBoton } from "../_ui/boton.tsx";
import { Enlace } from "../_ui/enlace-next.ts";
import { Tabla } from "../_ui/tabla.tsx";
import { TarjetaKpi } from "../_ui/tarjeta-kpi.tsx";
import {
  DecisionArca,
  FormularioLoteArca,
  SubirExcelArca,
} from "./formularios-cruce-arca.tsx";
import { dmy, Pesos, SECCION } from "./piezas.tsx";
import { rutaDe, rutaDeExporte } from "./ruta.ts";

type Cruce = Awaited<ReturnType<typeof leerCruce>>;
type Fila = NonNullable<Cruce>["lineas"][number];

const comprobante = ({ tipo, puntoVenta, numero }: LineaArca) =>
  comprobanteArca(tipo, puntoVenta, numero);
const mostrar = (valor: string | bigint | null) =>
  typeof valor === "string" ? dmy(valor) : <Pesos centavos={valor} />;
const sumaIva = (filas: Fila[]) =>
  filas.reduce((suma, { linea }) => suma + linea.iva, 0n);

function GrupoCruce({
  titulo,
  cantidad,
  plegado = false,
  children,
}: {
  readonly titulo: string;
  readonly cantidad: number;
  readonly plegado?: boolean;
  readonly children: ReactNode;
}) {
  const nombre = `${titulo} (${cantidad})`;
  if (plegado)
    return (
      <details className={SECCION}>
        <summary className="cursor-pointer font-semibold">{nombre}</summary>
        <div className="mt-3">{children}</div>
      </details>
    );
  return (
    <section className={SECCION}>
      <h2 className="m-0 text-base font-semibold">{nombre}</h2>
      {children}
    </section>
  );
}

function FilasCerradas({ filas }: { readonly filas: Fila[] }) {
  return filas.length ? (
    <Tabla
      cabeceras={["Fecha", "Comprobante", "Proveedor", "Total", "Egreso"]}
      derecha={[3]}
    >
      {filas.map(({ id, linea, estado, egreso }) => (
        <tr key={id}>
          <td>{dmy(linea.fecha)}</td>
          <td>{comprobante(linea)}</td>
          <td>{linea.razonSocial}</td>
          <td className="text-right">
            <Pesos centavos={linea.total} />
          </td>
          <td>
            {egreso && (
              <Enlace href={`/egresos/${egreso.id}`}>
                {estado === "cargado" ? "Cargado" : "Abrir egreso"}
              </Enlace>
            )}
          </td>
        </tr>
      ))}
    </Tabla>
  ) : (
    <p className="m-0 text-sm text-texto-2">Sin comprobantes.</p>
  );
}

export function PestanaCruceArca({
  mes,
  cruce,
  descartesDeVista,
}: {
  readonly mes: string;
  readonly cruce: Cruce;
  readonly descartesDeVista: string | string[] | undefined;
}) {
  if (!cruce)
    return (
      <>
        <Vacio
          titulo="Todavía no hay un cruce con ARCA para este mes"
          texto="Subí el Excel de Mis Comprobantes Recibidos."
        />
        <section className={SECCION}>
          <SubirExcelArca mes={mes} />
        </section>
      </>
    );
  const descartes = new Set(
    typeof descartesDeVista === "string"
      ? [descartesDeVista]
      : (descartesDeVista ?? []),
  );
  const coinciden = cruce.lineas.filter(
    ({ estado }) => estado === "coincide" || estado === "cargado",
  );
  const difieren = cruce.lineas.filter(({ estado }) => estado === "difiere");
  const posibles = cruce.lineas.filter(
    ({ estado, id }) => estado === "posible" && !descartes.has(id),
  );
  const noCorresponde = cruce.lineas.filter(
    ({ estado }) => estado === "no_corresponde",
  );
  const soloArca = cruce.lineas.filter(
    ({ estado, id }) =>
      estado === "solo_arca" ||
      estado === "revisar" ||
      (estado === "posible" && descartes.has(id)),
  );
  const fechaCarga = new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    dateStyle: "short",
    timeStyle: "short",
  }).format(cruce.creadoEn);
  const noEs = (id: string) => {
    const consulta = new URLSearchParams();
    for (const fila of cruce.lineas)
      if (
        fila.estado === "posible" &&
        (fila.id === id || descartes.has(fila.id))
      )
        consulta.append("noEs", fila.id);
    return `${rutaDe(mes, "arca")}&${consulta}`;
  };
  return (
    <>
      <section className={SECCION}>
        <h2 className="m-0 break-all text-base font-semibold">
          {cruce.nombreArchivo}
        </h2>
        <p className="m-0 text-sm text-texto-2">
          {cruce.lineas.length} comprobantes · {dmy(cruce.desde)} a{" "}
          {dmy(cruce.hasta)}
        </p>
        <p className="m-0 text-sm text-texto-2">
          Subido por {cruce.autor} el {fechaCarga}
        </p>
        <details>
          <summary className="mb-2 cursor-pointer font-medium">
            Subir otro
          </summary>
          <SubirExcelArca key={cruce.id} mes={mes} />
        </details>
      </section>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        <TarjetaKpi
          titulo="Coinciden"
          valor={coinciden.length}
          detalle={
            <>
              IVA <Pesos centavos={sumaIva(coinciden)} />
            </>
          }
          tamano="chica"
        />
        <TarjetaKpi titulo="Difieren" valor={difieren.length} tamano="chica" />
        <TarjetaKpi
          titulo="Posible coincidencia"
          valor={posibles.length}
          tamano="chica"
        />
        <TarjetaKpi
          titulo="Solo en ARCA"
          valor={soloArca.length}
          detalle={
            <>
              IVA{" "}
              <Pesos
                centavos={sumaIva(
                  soloArca.filter(({ linea }) => linea.moneda === "$"),
                )}
              />
            </>
          }
          tamano="chica"
        />
        <TarjetaKpi
          titulo="Solo en el sistema"
          valor={cruce.soloSistema.length}
          tamano="chica"
        />
      </div>
      <GrupoCruce titulo="Solo en ARCA" cantidad={soloArca.length}>
        {soloArca.length ? (
          <>
            <p className="m-0 text-sm text-texto-2">
              Entran con concepto “Compra según ARCA” y centro de costo General;
              después se editan. Los proveedores nuevos quedan para revisar.
            </p>
            <FormularioLoteArca
              key={`${cruce.id}:${soloArca.map(({ id, estado }) => `${id}:${estado}`).join(",")}`}
              mes={mes}
              cruceId={cruce.id}
              cuentas={cruce.cuentas}
              filas={soloArca.map(
                ({ id, linea, proveedorNuevo, motivo, estado }) => ({
                  ...prepararCompraArca(linea),
                  id,
                  proveedorNuevo,
                  fecha: linea.fecha,
                  proveedor: linea.razonSocial,
                  total: linea.total,
                  neto: linea.netoGravado,
                  iva: linea.iva,
                  motivo:
                    estado === "posible"
                      ? "Descartaste la coincidencia para esta vista. Cargá el comprobante a mano."
                      : motivo,
                }),
              )}
            />
          </>
        ) : (
          <p className="m-0 text-sm text-texto-2">Sin comprobantes.</p>
        )}
      </GrupoCruce>
      <GrupoCruce
        titulo="Están en los dos pero no coinciden"
        cantidad={difieren.length}
      >
        {difieren.length ? (
          <Tabla
            cabeceras={[
              "Comprobante",
              "Proveedor",
              "Campo",
              "ARCA",
              "Sistema",
              "Egreso",
            ]}
          >
            {difieren.flatMap(({ id, linea, egreso, diferencias }) =>
              diferencias.map(({ campo, arca, sistema }) => (
                <tr key={`${id}:${campo}`}>
                  <td>{comprobante(linea)}</td>
                  <td>{linea.razonSocial}</td>
                  <td>{campo}</td>
                  <td>{mostrar(arca)}</td>
                  <td className="text-peligro">{mostrar(sistema)}</td>
                  <td>
                    {egreso && (
                      <Enlace href={`/egresos/${egreso.id}`}>
                        Abrir egreso
                      </Enlace>
                    )}
                  </td>
                </tr>
              )),
            )}
          </Tabla>
        ) : (
          <p className="m-0 text-sm text-texto-2">Sin diferencias.</p>
        )}
      </GrupoCruce>
      <GrupoCruce titulo="Posible coincidencia" cantidad={posibles.length}>
        {posibles.length ? (
          posibles.map(({ id, linea, candidatos }) => (
            <article
              key={id}
              className="grid gap-3 rounded-control border border-borde p-3 sm:grid-cols-2"
            >
              <div>
                <h3 className="m-0 font-medium">ARCA</h3>
                <p className="m-0">
                  {comprobante(linea)} · {linea.razonSocial}
                </p>
                <span className="text-sm text-texto-2">
                  {dmy(linea.fecha)} · <Pesos centavos={linea.total} />
                </span>
              </div>
              <div>
                <h3 className="m-0 font-medium">Sistema</h3>
                <ul className="my-2 flex list-none flex-col gap-2 p-0">
                  {candidatos.map((candidato) => (
                    <li
                      key={candidato.id}
                      className="flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <Enlace href={`/egresos/${candidato.id}`}>
                          {candidato.concepto}
                        </Enlace>
                        <div className="text-sm text-texto-2">
                          {dmy(candidato.fecha)} ·{" "}
                          <Pesos centavos={candidato.totalCentavos} /> ·{" "}
                          {candidato.centroCosto}
                        </div>
                      </div>
                      {candidato.numero === null && (
                        <DecisionArca
                          mes={mes}
                          lineaId={id}
                          egresoId={candidato.id}
                        />
                      )}
                    </li>
                  ))}
                </ul>
                <Enlace
                  href={noEs(id)}
                  scroll={false}
                  className={clasesDeBoton("fantasma")}
                >
                  No es
                </Enlace>
              </div>
            </article>
          ))
        ) : (
          <p className="m-0 text-sm text-texto-2">
            Sin coincidencias posibles.
          </p>
        )}
      </GrupoCruce>
      <GrupoCruce
        titulo="Solo en el sistema"
        cantidad={cruce.soloSistema.length}
      >
        <div>
          <a
            href={rutaDeExporte(mes, "faltantes-arca")}
            download
            className={clasesDeBoton("secundario")}
          >
            Bajar Excel
          </a>
        </div>
        {cruce.soloSistema.length ? (
          <Tabla
            cabeceras={["Fecha", "Comprobante", "Proveedor", "Total", "Motivo"]}
            derecha={[3]}
          >
            {cruce.soloSistema.map(({ egreso, motivo }) => (
              <tr key={egreso.id}>
                <td>{dmy(egreso.fecha)}</td>
                <td>
                  <Enlace href={`/egresos/${egreso.id}`}>
                    {egreso.tipo &&
                    egreso.puntoVenta !== null &&
                    egreso.numero !== null
                      ? comprobanteArca(
                          egreso.tipo,
                          egreso.puntoVenta,
                          egreso.numero,
                        )
                      : egreso.concepto}
                  </Enlace>
                </td>
                <td>{egreso.proveedor ?? "—"}</td>
                <td className="text-right">
                  <Pesos centavos={egreso.totalCentavos} />
                </td>
                <td>
                  <span className="whitespace-nowrap rounded-full bg-superficie-2 px-2 py-1 text-xs">
                    {motivo}
                  </span>
                </td>
              </tr>
            ))}
          </Tabla>
        ) : (
          <p className="m-0 text-sm text-texto-2">Sin comprobantes.</p>
        )}
      </GrupoCruce>
      <GrupoCruce titulo="Coinciden" cantidad={coinciden.length} plegado>
        <FilasCerradas filas={coinciden} />
      </GrupoCruce>
      <GrupoCruce
        titulo="No corresponde"
        cantidad={noCorresponde.length}
        plegado
      >
        <FilasCerradas filas={noCorresponde} />
      </GrupoCruce>
    </>
  );
}
