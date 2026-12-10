/**
 * Egresos: lo que sale, en una tabla propia con el patrón de Ingresos (tarjetas
 * en celular, totales por moneda al pie). Alta, edición y baja abren la ventana
 * del ABM sobre este mismo listado; «Registrar pago» abre la de pago
 * (`?pagar=<id>`, F3-07) en los egresos que todavía deben algo.
 */

import { HandCoins, Pencil, Plus, Repeat, Trash2 } from "lucide-react";
import { redirect } from "next/navigation.js";
import type { ReactNode } from "react";
import { SIN_CAMBIO } from "../../casos-uso/abm/cambio.ts";
import { camposDe, valoresDeAlta } from "../../casos-uso/abm/definicion.ts";
import {
  EGRESOS,
  sinArchivoDelComprobante,
} from "../../casos-uso/abm/egresos.ts";
import { PROVEEDORES } from "../../casos-uso/abm/proveedores.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import {
  generarPendientes,
  OBSERVACION_ESTIMADO,
} from "../../server/gastos-recurrentes.ts";
import { precargaDeEgreso } from "../../server/obligaciones.ts";
import { prepararGastoBancario } from "../../server/operaciones/bancos.ts";
import { hoyISO } from "../_inicio/formato.ts";
import { EncabezadoDePlata } from "../_plata/encabezado-de-plata.tsx";
import { centavosDe, montoDe } from "../_plata/importes-escritos.ts";
import {
  Importe,
  ListaDeTarjetas,
  Paginas,
  TarjetaDeFila,
  Totales,
  Vacio,
} from "../_plata/piezas.tsx";
import { clasesDeBoton } from "../_ui/boton.tsx";
import { cn } from "../_ui/cn.ts";
import { Enlace } from "../_ui/enlace-next.ts";
import { FiltroDePeriodo } from "../_ui/filtro-de-periodo.tsx";
import { IconoDeDocumento } from "../_ui/icono-de-documento.tsx";
import {
  BuscadorDeListado,
  consultaDe,
  enlace,
  vistaDe,
} from "../_ui/listado-abm.tsx";
import { Marco } from "../_ui/marco.tsx";
import { ejecutarDesdePantalla } from "../_ui/operacion-desde-pantalla.ts";
import {
  CLASES_DE_ACCIONES,
  CLASES_DE_ENLACE_DE_FILA,
  CLASES_DE_FILA_ENLAZADA,
  cabeceraOrdenable,
  Tabla,
} from "../_ui/tabla.tsx";
import { Ventana } from "../_ui/ventana.tsx";
import { VentanaDePago } from "../_ui/ventana-de-movimiento.tsx";
import { sesionExigida } from "../(auth)/sesion-actual.ts";
import {
  ContenidoDeVentana,
  type PropsListado,
  ventanaPedida,
} from "../catalogo/_abm/paginas.tsx";
import { LectorDeComprobante } from "../ia/lector-de-comprobante.tsx";
import {
  crearDesdeExtracto,
  crearEgreso,
  registrarEgresoFiscal,
} from "./acciones.ts";
import { FilasDeDesglose } from "./filas-de-desglose.tsx";

const { ruta } = EGRESOS;

function BotonDeIcono({
  href,
  texto,
  peligro = false,
  children,
}: {
  readonly href: string;
  readonly texto: string;
  readonly peligro?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <Enlace
      href={href}
      scroll={false}
      aria-label={texto}
      title={texto}
      className={cn(
        "presionable grid size-8 place-items-center pointer-coarse:size-10 rounded-md text-texto-2 no-underline hover:bg-superficie-3",
        peligro ? "hover:text-peligro" : "hover:text-texto",
      )}
    >
      {children}
    </Enlace>
  );
}

function Vencido() {
  return (
    <span className="inline-flex w-fit items-center rounded-full bg-peligro-suave px-2 py-0.5 text-xs font-medium whitespace-nowrap text-peligro ring-1 ring-peligro/20 ring-inset">
      Vencido
    </span>
  );
}

/** Chip de un egreso que genera un gasto recurrente: enlaza al gasto. */
function Recurrente({ gastoId }: { readonly gastoId: string }) {
  return (
    <Enlace
      href={`/egresos/recurrentes?editar=${gastoId}`}
      scroll={false}
      className="inline-flex w-fit items-center gap-1 rounded-full bg-superficie-3 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-texto-2 no-underline ring-1 ring-borde ring-inset hover:text-texto"
    >
      <Repeat aria-hidden="true" className="size-3" />
      Recurrente
    </Enlace>
  );
}

function Estimado() {
  return (
    <span className="inline-flex w-fit items-center rounded-full bg-aviso-suave px-2 py-0.5 text-xs font-medium whitespace-nowrap text-aviso ring-1 ring-aviso/20 ring-inset">
      estimado
    </span>
  );
}

/** Un comprobante fiscal sin su archivo: se adjunta editando el egreso o desde su detalle fiscal. */
function SinComprobante() {
  return (
    <span
      data-sin-comprobante
      className="inline-flex w-fit items-center rounded-full bg-aviso-suave px-2 py-0.5 text-xs font-medium whitespace-nowrap text-aviso ring-1 ring-aviso/20 ring-inset"
    >
      sin comprobante
    </span>
  );
}

/** Una factura A sin desglose: el contador o un administrador la completa en su detalle (B1). */
function SinDetalleFiscal() {
  return (
    <span
      data-sin-detalle-fiscal
      className="inline-flex w-fit items-center rounded-full bg-aviso-suave px-2 py-0.5 text-xs font-medium whitespace-nowrap text-aviso ring-1 ring-aviso/20 ring-inset"
    >
      sin detalle fiscal
    </span>
  );
}

function SinCambio() {
  return <span className="block text-[12px] text-texto-3">TC sin cargar</span>;
}

export default async function Egresos({ searchParams }: PropsListado) {
  const sesion = await sesionExigida();
  const parametros = await searchParams;
  await generarPendientes();
  const listado = await armado().abm.listar(EGRESOS, parametros);
  const deGasto = new Map(
    (
      await armado().prisma.egreso.findMany({
        where: {
          id: { in: listado.registros.map(({ valor }) => valor.id) },
          gastoRecurrenteId: { not: null },
        },
        select: { id: true, gastoRecurrenteId: true },
      })
    ).map(({ id, gastoRecurrenteId }) => [id, gastoRecurrenteId ?? ""]),
  );
  const pendientes = new Set(await armado().pagos.pendientes());
  const sinDetalleFiscal = await armado().detalleFiscal.sinDetalle(
    listado.registros.map(({ valor }) => valor.id),
  );
  const vista = vistaDe(listado);
  const pedida = ventanaPedida(parametros);
  const { email, rol } = sesion.usuario;
  const puedeEscribir = EGRESOS.rolesQueEscriben.includes(rol);
  const origen =
    puedeEscribir &&
    pedida?.clave === "nuevo" &&
    typeof parametros.cuenta === "string" &&
    typeof parametros.lineaExtracto === "string"
      ? { cuentaId: parametros.cuenta, lineaId: parametros.lineaExtracto }
      : null;
  const gastoBancario =
    origen === null
      ? null
      : await ejecutarDesdePantalla(prepararGastoBancario, origen);
  const obligacion =
    pedida?.clave === "nuevo" && typeof parametros.obligacion === "string"
      ? parametros.obligacion
      : null;
  const fiscal =
    obligacion !== null && rol === "administrador"
      ? await precargaDeEgreso(obligacion)
      : null;
  if (obligacion !== null && fiscal === null)
    redirect("/impuestos/obligaciones");
  const volverDelAlta =
    origen !== null
      ? `/catalogo/cuentas/${encodeURIComponent(origen.cuentaId)}?tab=conciliar`
      : fiscal === null
        ? enlace(ruta, vista)
        : `/impuestos/obligaciones?anio=${fiscal.vencimiento.periodo.slice(0, 4)}&vencimiento=${fiscal.vencimiento.id}`;
  const hoy = hoyISO();
  const aPagar =
    puedeEscribir && typeof parametros.pagar === "string"
      ? parametros.pagar
      : null;
  const { registros, celdas, total, pagina, paginas, orden, direccion } =
    listado;

  const filas = registros.map(({ valor }) => {
    const [
      fecha = "",
      concepto = "",
      centro = "",
      proveedor = "",
      importe = "",
      cambio = "",
      vence = "",
    ] = celdas[valor.id] ?? [];
    const conSaldo = pendientes.has(valor.id);
    return {
      id: valor.id,
      fecha,
      concepto,
      detalle: [proveedor, centro].filter((t) => t !== "").join(" · "),
      importe,
      sinCambio: cambio === SIN_CAMBIO,
      vence,
      conSaldo,
      gastoId: deGasto.get(valor.id) ?? null,
      estimado: (valor.observaciones ?? "").includes(OBSERVACION_ESTIMADO),
      documentoId: valor.comprobanteId,
      sinDetalleFiscal: sinDetalleFiscal.has(valor.id),
      sinComprobante: sinArchivoDelComprobante(valor),
      vencido:
        conSaldo && valor.vencimiento !== null && valor.vencimiento < hoy,
    };
  });

  const porMoneda = new Map<string, bigint>();
  for (const { importe } of filas) {
    const moneda = importe.split(" ")[0] ?? "";
    porMoneda.set(moneda, (porMoneda.get(moneda) ?? 0n) + centavosDe(importe));
  }

  const conVentana = (clave: "editar" | "baja", id: string) =>
    enlace(ruta, vista, { clave, valor: id });
  const ordenable = (texto: string, columna: string) =>
    cabeceraOrdenable(texto, columna, { orden, direccion }, (o, d) =>
      enlace(ruta, { ...vista, orden: o, direccion: d, pagina: 1 }),
    );
  const conAcciones =
    puedeEscribir || filas.some((f) => f.documentoId !== null);
  const acciones = (fila: (typeof filas)[number]) =>
    conAcciones ? (
      <div className="flex items-center justify-end gap-0.5">
        <IconoDeDocumento id={fila.documentoId} />
        {puedeEscribir ? (
          <>
            <BotonDeIcono href={conVentana("editar", fila.id)} texto="Editar">
              <Pencil aria-hidden="true" className="size-4" />
            </BotonDeIcono>
            <BotonDeIcono
              href={conVentana("baja", fila.id)}
              texto="Dar de baja"
              peligro
            >
              <Trash2 aria-hidden="true" className="size-4" />
            </BotonDeIcono>
            {fila.conSaldo ? (
              <BotonDeIcono
                href={`${enlace(ruta, vista)}&pagar=${fila.id}`}
                texto="Registrar pago"
              >
                <HandCoins aria-hidden="true" className="size-4" />
              </BotonDeIcono>
            ) : null}
          </>
        ) : null}
      </div>
    ) : undefined;
  const filtrado =
    listado.buscar !== "" || listado.filtros.some((f) => f.elegido !== "");

  return (
    <Marco email={email} rol={rol} rutaActual={ruta}>
      <main className="flex flex-col gap-5">
        <EncabezadoDePlata
          activa="egresos"
          periodo={listado.periodo}
          accion={
            <div className="flex flex-wrap items-center gap-2">
              <Enlace
                href="/egresos/recurrentes"
                className={clasesDeBoton("secundario")}
              >
                <Repeat aria-hidden="true" />
                Recurrentes
              </Enlace>
              {puedeEscribir ? (
                <Enlace
                  href="/egresos?nuevo=1"
                  scroll={false}
                  className={clasesDeBoton("primario")}
                >
                  <Plus aria-hidden="true" />
                  Registrar egreso
                </Enlace>
              ) : null}
            </div>
          }
        />
        {listado.periodo ? (
          <FiltroDePeriodo hoy={listado.hoy} periodo={listado.periodo} />
        ) : null}
        <BuscadorDeListado
          ruta={ruta}
          buscar={listado.buscar}
          filtros={listado.filtros}
          periodo={listado.periodo}
          orden={orden}
          direccion={direccion}
        />
        {total === 0 ? (
          <Vacio
            titulo={
              filtrado
                ? "No encontramos egresos con esa búsqueda."
                : "Todavía no se cargó ningún egreso."
            }
            {...(filtrado
              ? { texto: "Probá con otras palabras o sacá los filtros." }
              : {})}
          />
        ) : (
          <>
            <div className="hidden md:block [&_th:nth-child(4)]:text-right">
              <Tabla
                titulo="Egresos"
                cabeceras={[
                  ordenable("Fecha", "fecha"),
                  ordenable("Concepto", "concepto"),
                  "Vence",
                  ordenable("Importe", "importe"),
                  ...(conAcciones ? ["Acciones"] : []),
                ]}
              >
                {filas.map((fila) => (
                  <tr key={fila.id} className={CLASES_DE_FILA_ENLAZADA}>
                    <td className="cifras whitespace-nowrap">{fila.fecha}</td>
                    <td className="w-full max-w-0">
                      <Enlace
                        href={`${ruta}/${fila.id}`}
                        className={cn(
                          CLASES_DE_ENLACE_DE_FILA,
                          "block truncate",
                        )}
                      >
                        {fila.concepto}
                      </Enlace>
                      {fila.detalle === "" ? null : (
                        <span className="block truncate text-[12px] text-texto-3">
                          {fila.detalle}
                        </span>
                      )}
                      {fila.gastoId === null &&
                      !fila.sinDetalleFiscal &&
                      !fila.sinComprobante ? null : (
                        <span className="mt-1 flex flex-wrap gap-1">
                          {fila.gastoId === null ? null : (
                            <Recurrente gastoId={fila.gastoId} />
                          )}
                          {fila.estimado ? <Estimado /> : null}
                          {fila.sinDetalleFiscal ? <SinDetalleFiscal /> : null}
                          {fila.sinComprobante ? <SinComprobante /> : null}
                        </span>
                      )}
                    </td>
                    <td className="cifras whitespace-nowrap">
                      {fila.vence === "" ? null : (
                        <span className="flex flex-col gap-1">
                          {fila.vence}
                          {fila.vencido ? <Vencido /> : null}
                        </span>
                      )}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <Importe texto={fila.importe} />
                      {fila.sinCambio ? <SinCambio /> : null}
                    </td>
                    {conAcciones ? (
                      <td
                        className={cn(CLASES_DE_ACCIONES, "whitespace-nowrap")}
                      >
                        {acciones(fila)}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </Tabla>
            </div>
            <ListaDeTarjetas>
              {filas.map((fila) => (
                <TarjetaDeFila
                  key={fila.id}
                  href={`${ruta}/${fila.id}`}
                  titulo={
                    <span className="block truncate">{fila.concepto}</span>
                  }
                  derecha={
                    <span className="flex shrink-0 flex-col items-end">
                      <Importe texto={fila.importe} />
                      {fila.sinCambio ? <SinCambio /> : null}
                    </span>
                  }
                  accion={acciones(fila)}
                >
                  <span className="cifras truncate text-[12px] text-texto-3">
                    {[fila.fecha, fila.detalle]
                      .filter((t) => t !== "")
                      .join(" · ")}
                  </span>
                  {fila.gastoId === null &&
                  !fila.sinDetalleFiscal &&
                  !fila.sinComprobante ? null : (
                    <span className="flex flex-wrap gap-1">
                      {fila.gastoId === null ? null : (
                        <Recurrente gastoId={fila.gastoId} />
                      )}
                      {fila.estimado ? <Estimado /> : null}
                      {fila.sinDetalleFiscal ? <SinDetalleFiscal /> : null}
                      {fila.sinComprobante ? <SinComprobante /> : null}
                    </span>
                  )}
                  {fila.vence === "" ? null : (
                    <span className="cifras flex items-center gap-2 text-[12px] text-texto-3">
                      Vence {fila.vence}
                      {fila.vencido ? <Vencido /> : null}
                    </span>
                  )}
                </TarjetaDeFila>
              ))}
            </ListaDeTarjetas>
            <Paginas
              texto={`Página ${pagina} de ${paginas} · ${total} en total`}
              anterior={
                pagina > 1
                  ? enlace(ruta, { ...vista, pagina: pagina - 1 })
                  : null
              }
              siguiente={
                pagina < paginas
                  ? enlace(ruta, { ...vista, pagina: pagina + 1 })
                  : null
              }
            />
            <Totales
              renglones={[...porMoneda].map(([moneda, centavos]) => ({
                etiqueta: `Total ${moneda}${paginas > 1 ? " de esta página" : ""}`,
                valor: `${moneda} ${montoDe(centavos)}`,
                dato: `data-total-${moneda.toLowerCase()}`,
              }))}
            />
          </>
        )}
      </main>
      {aPagar === null ? null : (
        <VentanaDePago egresoId={aPagar} rutaAlCerrar={enlace(ruta, vista)} />
      )}
      {gastoBancario?.ok === false ? (
        <Ventana titulo="Crear gasto" rutaAlCerrar={enlace(ruta, vista)}>
          <p role="alert" className="text-peligro">
            {gastoBancario.errores?._ ?? gastoBancario.mensaje}
          </p>
        </Ventana>
      ) : pedida === null ? null : (
        <ContenidoDeVentana
          definicion={EGRESOS}
          pedida={pedida}
          vuelta={consultaDe(vista)}
          rutaAlCerrar={volverDelAlta}
          accionDeAlta={
            origen !== null
              ? crearDesdeExtracto.bind(null, origen.cuentaId, origen.lineaId)
              : fiscal === null
                ? crearEgreso.bind(null, consultaDe(vista))
                : registrarEgresoFiscal.bind(
                    null,
                    fiscal.vencimiento.id,
                    Number(fiscal.vencimiento.periodo.slice(0, 4)),
                  )
          }
          // El alta común lleva el desglose fiscal en el mismo formulario: lo
          // completa el lector o la persona, y se guarda junto con el egreso.
          despuesDeAlta={
            origen === null && fiscal === null
              ? {
                  importe: (
                    <FilasDeDesglose titulo="Desglose fiscal (opcional; en la moneda del importe)" />
                  ),
                }
              : undefined
          }
          antesDelAlta={
            gastoBancario?.ok ? (
              <p className="text-sm text-texto-3">
                Se registra pagado desde {gastoBancario.valor.cuenta} y queda
                conciliado con la línea del extracto.
              </p>
            ) : fiscal !== null ? (
              <p className="text-sm text-texto-3">
                Este egreso queda vinculado a{" "}
                {fiscal.vencimiento.obligacion.nombre} del período{" "}
                {fiscal.vencimiento.periodo}.
              </p>
            ) : puedeEscribir ? (
              <LectorDeComprobante
                modo="alta"
                proveedor={{
                  campos: camposDe(PROVEEDORES),
                  elegibles: await armado().abm.opciones(PROVEEDORES),
                  inicial: { escrito: valoresDeAlta(PROVEEDORES), errores: {} },
                }}
              />
            ) : null
          }
          // El vencimiento arranca en hoy (pedido de Eduardo, 02/12): un egreso sin
          // vencimiento quedaba perdido al final de «Por pagar». Se cambia a mano
          // o lo pisa la lectura del comprobante con el vencimiento impreso.
          preseleccion={{
            vencimiento: hoy,
            ...(gastoBancario?.ok ? gastoBancario.valor.escrito : {}),
            ...fiscal?.escrito,
            ...(typeof parametros.servicio === "string"
              ? { servicioId: parametros.servicio }
              : {}),
          }}
        />
      )}
    </Marco>
  );
}
