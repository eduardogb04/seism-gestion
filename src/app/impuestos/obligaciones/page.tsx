import type { CamposAbm } from "../../../casos-uso/abm/definicion.ts";
import { hoyISO } from "../../../casos-uso/compartido/hoy.ts";
import { ACEPTA } from "../../../casos-uso/documentos/documentos.ts";
import {
  ANIO_FISCAL,
  aDiaFiscal,
  ID_FISCAL,
  listarVencimientos,
  mostrarImporteFiscal,
  sugerenciaDelVencimiento,
} from "../../../server/obligaciones.ts";
import { Boton, clasesDeBoton } from "../../_ui/boton.tsx";
import { Enlace } from "../../_ui/enlace-next.ts";
import { ErrorEnPantalla } from "../../_ui/error-en-pantalla.tsx";
import { FormularioAbm } from "../../_ui/formulario-abm.tsx";
import { Marco } from "../../_ui/marco.tsx";
import { Tabla } from "../../_ui/tabla.tsx";
import { Tarjeta } from "../../_ui/tarjeta.tsx";
import { Ventana } from "../../_ui/ventana.tsx";
import { accesoDeAdministrador } from "../../(auth)/sesion-actual.ts";
import { guardarVencimiento } from "./acciones.ts";

const RUTA = "/impuestos/obligaciones";
const PADRON = "/configuracion/impuestos/obligaciones";
const fechaVisible = (fecha: Date) =>
  aDiaFiscal(fecha).split("-").reverse().join("/");

const camposEdicion: CamposAbm = [
  ["fecha", { tipo: "fecha", etiqueta: "Vencimiento" }],
  ["importe", { tipo: "texto", etiqueta: "Importe a pagar", opcional: true }],
  [
    "moneda",
    {
      tipo: "opcion",
      etiqueta: "Moneda",
      opciones: [
        { valor: "ARS", etiqueta: "Pesos (ARS)" },
        { valor: "USD", etiqueta: "Dólares (USD)" },
      ],
    },
  ],
];
const camposPresentacion: CamposAbm = [
  ["fecha", { tipo: "fecha", etiqueta: "Fecha de presentación" }],
];

function importeEscrito(centavos: bigint | null) {
  if (centavos === null) return "";
  return `${centavos / 100n},${String(centavos % 100n).padStart(2, "0")}`;
}

export default async function ObligacionesFiscales({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const acceso = await accesoDeAdministrador();
  if (acceso.tipo === "prohibido")
    return (
      <Tarjeta>
        <ErrorEnPantalla error={acceso.error} />
      </Tarjeta>
    );

  const p = await searchParams;
  const { email, rol } = acceso.sesion.usuario;
  const hoy = hoyISO();
  const anioPedido = ANIO_FISCAL.safeParse(
    typeof p.anio === "string" ? p.anio : undefined,
  );
  const anio = anioPedido.success ? anioPedido.data : Number(hoy.slice(0, 4));
  const filas = await listarVencimientos(anio);
  const id = ID_FISCAL.safeParse(p.vencimiento);
  const v = id.success ? filas.find((f) => f.id === id.data) : undefined;
  const ruta = `${RUTA}?anio=${anio}`;
  const detalle = v === undefined ? ruta : `${ruta}&vencimiento=${v.id}`;
  const modo =
    p.modo === "editar" ||
    (p.modo === "presentar" && v?.presentadoEn === null) ||
    (p.modo === "pagar" && v?.pagadoEn === null)
      ? p.modo
      : null;
  const sugerido = v === undefined ? null : await sugerenciaDelVencimiento(v);
  const generados =
    typeof p.generados === "string" && /^\d+$/.test(p.generados)
      ? Number(p.generados)
      : null;

  return (
    <Marco email={email} rol={rol} rutaActual="/impuestos">
      <main className="flex flex-col gap-5">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Enlace href="/impuestos">Impuestos</Enlace>
            <h1 className="m-0 mt-2 text-2xl font-semibold">
              Vencimientos de obligaciones fiscales
            </h1>
          </div>
          <Enlace href={PADRON} className={clasesDeBoton("secundario")}>
            Configurar obligaciones
          </Enlace>
        </header>
        <form method="get" className="flex flex-wrap items-center gap-2">
          <label htmlFor="anio-vencimientos">Año del período</label>
          <input
            id="anio-vencimientos"
            name="anio"
            type="number"
            min="1900"
            max="9998"
            defaultValue={anio}
            className="h-9 rounded-control border border-borde-control bg-superficie px-2 cifras text-right"
          />
          <Boton variante="secundario" type="submit">
            Ver año
          </Boton>
        </form>
        {generados === null ? null : (
          <p role="status" className="text-sm text-texto-3">
            Vencimientos nuevos: {generados}.
          </p>
        )}
        {filas.length === 0 ? (
          <p className="text-texto-3">No hay vencimientos para ese año.</p>
        ) : (
          <Tabla
            cabeceras={["Obligación", "Período", "Vence", "Importe", "Estado"]}
            derecha={[3]}
            titulo="Vencimientos fiscales"
          >
            {filas.map((f) => (
              <tr key={f.id}>
                <td>
                  <Enlace href={`${ruta}&vencimiento=${f.id}`} scroll={false}>
                    {f.obligacion.nombre}
                  </Enlace>
                </td>
                <td className="text-texto-3">{f.periodo}</td>
                <td>{fechaVisible(f.fecha)}</td>
                <td className="cifras text-right">
                  {mostrarImporteFiscal(f.importeCentavos, f.importeMoneda)}
                </td>
                <td className="whitespace-nowrap">
                  {f.presentadoEn === null ? "Sin presentar" : "Presentado"}
                  <span className="text-texto-3">
                    {" · "}
                    {f.pagadoEn === null ? "sin pagar" : "pagado"}
                  </span>
                </td>
              </tr>
            ))}
          </Tabla>
        )}
      </main>
      {v === undefined ? null : (
        <Ventana
          titulo={`${v.obligacion.nombre} · ${v.periodo}`}
          rutaAlCerrar={modo === null ? ruta : detalle}
        >
          {modo === null ? (
            <div className="flex flex-col gap-4">
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <dt className="text-texto-3">Vencimiento</dt>
                <dd>{fechaVisible(v.fecha)}</dd>
                <dt className="text-texto-3">Importe a pagar</dt>
                <dd className="cifras text-right">
                  {mostrarImporteFiscal(v.importeCentavos, v.importeMoneda)}
                </dd>
                {sugerido === null ? null : (
                  <>
                    <dt className="text-texto-3">Importe sugerido</dt>
                    <dd className="cifras text-right">
                      {mostrarImporteFiscal(sugerido.centavos, sugerido.moneda)}
                    </dd>
                  </>
                )}
                <dt className="text-texto-3">Presentación</dt>
                <dd>
                  {v.presentadoEn === null
                    ? "Sin presentar"
                    : `${fechaVisible(v.presentadoEn)} · ${v.presentadoPor?.nombre ?? v.presentadoPor?.email ?? ""}`}
                </dd>
                <dt className="text-texto-3">Pago</dt>
                <dd>
                  {v.pagadoEn === null ? "Pendiente" : "Pagado"}
                  {v.egresoId === null ? null : (
                    <>
                      {" "}
                      ·{" "}
                      <Enlace href={`/egresos/${v.egresoId}`}>
                        Ver egreso
                      </Enlace>
                    </>
                  )}
                </dd>
              </dl>
              {v.acuseId === null ? null : (
                <a href={`/documentos/${v.acuseId}`}>Descargar acuse</a>
              )}
              <div className="flex flex-wrap gap-2">
                <Enlace
                  href={`${detalle}&modo=editar`}
                  scroll={false}
                  className={clasesDeBoton("secundario")}
                >
                  Editar vencimiento
                </Enlace>
                {v.presentadoEn === null ? (
                  <Enlace
                    href={`${detalle}&modo=presentar`}
                    scroll={false}
                    className={clasesDeBoton("secundario")}
                  >
                    Marcar presentado
                  </Enlace>
                ) : null}
                {v.pagadoEn === null ? (
                  <Enlace
                    href={`${detalle}&modo=pagar`}
                    scroll={false}
                    className={clasesDeBoton("primario")}
                  >
                    Marcar pagado
                  </Enlace>
                ) : null}
              </div>
            </div>
          ) : (
            <FormularioAbm
              key={modo}
              accion={guardarVencimiento.bind(null, modo, v.id, anio)}
              campos={
                modo === "editar"
                  ? camposEdicion
                  : modo === "presentar"
                    ? camposPresentacion
                    : []
              }
              elegibles={{}}
              archivo={
                modo === "presentar"
                  ? {
                      nombre: "archivo",
                      etiqueta: "Acuse (opcional)",
                      accept: ACEPTA,
                    }
                  : undefined
              }
              inicial={{
                escrito: {
                  fecha: modo === "presentar" ? hoy : aDiaFiscal(v.fecha),
                  importe: importeEscrito(v.importeCentavos),
                  moneda: v.importeMoneda ?? "ARS",
                },
                errores: {},
              }}
              rutaAlCancelar={detalle}
              enviar={{
                texto:
                  modo === "pagar"
                    ? "Marcar pagado sin egreso"
                    : modo === "presentar"
                      ? "Marcar presentado"
                      : "Guardar",
                variante: modo === "pagar" ? "secundario" : "primario",
              }}
            >
              {modo === "pagar" ? (
                <Enlace
                  href={`/egresos?nuevo=1&obligacion=${v.id}`}
                  className={clasesDeBoton("primario")}
                >
                  Registrar el pago
                </Enlace>
              ) : modo === "editar" && sugerido !== null ? (
                <p className="m-0 text-sm text-texto-3">
                  Importe sugerido:{" "}
                  {mostrarImporteFiscal(sugerido.centavos, sugerido.moneda)}.
                </p>
              ) : null}
            </FormularioAbm>
          )}
        </Ventana>
      )}
    </Marco>
  );
}
