import type { ReactNode } from "react";
import type { conciliacionDeCuenta } from "../../../../server/bancos/lecturas.ts";
import { Enlace } from "../../../_ui/enlace-next.ts";
import { FormularioAbm } from "../../../_ui/formulario-abm.tsx";
import { guardarEnCuenta } from "./acciones.ts";
import { Abrir, Cifra, diaDePantalla, Panel } from "./presentacion.tsx";
import { SeleccionConciliable } from "./seleccion-conciliable.tsx";

export type DatosConciliacion = Awaited<
  ReturnType<typeof conciliacionDeCuenta>
>;
type Linea = DatosConciliacion["banco"][number];

const vacio = { escrito: {}, errores: {} };
const cuerpo =
  "flex min-w-0 flex-col gap-1 border-t border-borde py-2 first:border-t-0";
const lineaDeTexto = "min-w-0 wrap-anywhere";

function Fila({
  fecha,
  centavos,
  moneda,
  children,
}: {
  readonly fecha: string;
  readonly centavos: bigint;
  readonly moneda: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
      <div className={lineaDeTexto}>
        {children}
        <span className="block text-xs text-texto-3">
          {diaDePantalla(fecha)}
        </span>
      </div>
      <div className="text-right text-sm">
        <Cifra centavos={centavos} moneda={moneda} />
      </div>
    </div>
  );
}

function AccionesDeLinea({
  linea,
  cuentaId,
  abrir,
}: {
  readonly linea: Linea;
  readonly cuentaId: string;
  readonly abrir: Abridor;
}) {
  const consultaGasto = new URLSearchParams({
    nuevo: "1",
    cuenta: cuentaId,
    lineaExtracto: linea.id,
  });
  return linea.estado === "posible_repetida" ? (
    <div className="flex flex-wrap gap-2">
      <Abrir href={abrir("otra", linea.id)}>Es otra</Abrir>
      <Abrir href={abrir("descartar", linea.id)}>Descartar</Abrir>
    </div>
  ) : (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
      {linea.centavos < 0n ? (
        <Enlace href={`/egresos?${consultaGasto}`}>Crear gasto</Enlace>
      ) : null}
      <Enlace href={abrir("transferirLinea", linea.id)} scroll={false}>
        Es una transferencia
      </Enlace>
      <Enlace href={abrir("socio", linea.id)} scroll={false}>
        {linea.centavos < 0n
          ? "Es un retiro de socio"
          : "Es un aporte de socio"}
      </Enlace>
      <Enlace href={abrir("ignorar", linea.id)} scroll={false}>
        Ignorar
      </Enlace>
    </div>
  );
}

type Abridor = (accion: string, id?: string) => string;

function ControlDeSaldo({
  control,
  moneda,
}: {
  readonly control: NonNullable<DatosConciliacion["control"]>;
  readonly moneda: string;
}) {
  const ajustado =
    control.libro === null
      ? null
      : control.libro + control.pendientes - control.ausentes;
  const diferencia = ajustado === null ? null : control.banco - ajustado;
  return (
    <Panel titulo={`Control al ${diaDePantalla(control.fecha)}`}>
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 text-sm [&_dd]:m-0 [&_dd]:text-right">
        <dt>Saldo informado por el banco</dt>
        <dd>
          <Cifra centavos={control.banco} moneda={moneda} />
        </dd>
        <dt>Saldo del libro</dt>
        <dd>
          <Cifra centavos={control.libro} moneda={moneda} />
        </dd>
        <dt>Más líneas pendientes del extracto</dt>
        <dd>
          <Cifra centavos={control.pendientes} moneda={moneda} />
        </dd>
        <dt>Menos registros que no aparecen en el banco</dt>
        <dd>
          <Cifra centavos={control.ausentes} moneda={moneda} />
        </dd>
        <dt>Saldo del libro ajustado</dt>
        <dd>
          <Cifra centavos={ajustado} moneda={moneda} />
        </dd>
        <dt className="font-semibold">
          Diferencia (banco menos libro ajustado)
        </dt>
        <dd
          className={
            diferencia !== null && diferencia !== 0n
              ? "font-semibold text-aviso"
              : "font-semibold"
          }
        >
          <Cifra centavos={diferencia} moneda={moneda} />
        </dd>
      </dl>
    </Panel>
  );
}

export function Conciliacion({
  datos,
  cuentaId,
  moneda,
  puede,
  gastosDelMes,
  consulta,
  abrir,
}: {
  readonly datos: DatosConciliacion;
  readonly cuentaId: string;
  readonly moneda: string;
  readonly puede: boolean;
  readonly gastosDelMes: "disponible" | "elegir-mes" | null;
  readonly consulta: string;
  readonly abrir: Abridor;
}) {
  const pendientes = datos.banco.filter(
    (l) => l.estado === "pendiente" && l.moneda === moneda,
  );
  const puedeAgrupar =
    puede &&
    pendientes.length > 0 &&
    (pendientes.length >= 2 || datos.disponibles.length > 0);
  const repetidas = datos.banco.filter((l) => l.estado === "posible_repetida");
  const ignoradas = datos.banco.filter((l) => l.estado === "ignorada");
  const propuestas = datos.propuestas.slice(0, 500);
  const porLinea = new Map(pendientes.map((l) => [l.id, l]));
  const porRegistro = new Map(datos.disponibles.map((r) => [r.id, r]));
  const ausentes = new Set(datos.ausentes);
  const ruta = `/catalogo/cuentas/${cuentaId}?${consulta}`;
  const selecciones = (
    <div className="grid min-w-0 gap-4 xl:grid-cols-2">
      <Panel titulo="Pendientes del extracto">
        {pendientes.length === 0 ? (
          <p className="m-0 text-sm text-texto-3">Sin líneas pendientes.</p>
        ) : null}
        {pendientes.map((linea) => (
          <div key={linea.id} className={cuerpo}>
            <Fila
              fecha={linea.fecha}
              centavos={linea.centavos}
              moneda={linea.moneda}
            >
              {puedeAgrupar ? (
                <label className="flex items-start gap-2">
                  <input
                    className="mt-1 shrink-0"
                    type="checkbox"
                    name="lineas"
                    value={linea.id}
                  />
                  <span>{linea.descripcion}</span>
                </label>
              ) : (
                linea.descripcion
              )}
              {linea.referencia ? (
                <span className="block text-xs text-texto-3">
                  {linea.referencia}
                </span>
              ) : null}
            </Fila>
            {puede ? (
              <AccionesDeLinea
                linea={linea}
                cuentaId={cuentaId}
                abrir={abrir}
              />
            ) : null}
          </div>
        ))}
      </Panel>
      <Panel titulo="Registros del sistema sin conciliar">
        {datos.disponibles.length === 0 ? (
          <p className="m-0 text-sm text-texto-3">Sin registros disponibles.</p>
        ) : null}
        {datos.disponibles.map((r) => (
          <div key={r.id} className={cuerpo}>
            <Fila fecha={r.fecha} centavos={r.centavos} moneda={r.moneda}>
              {puedeAgrupar ? (
                <label className="flex items-start gap-2">
                  <input
                    className="mt-1 shrink-0"
                    type="checkbox"
                    name="registros"
                    value={r.id}
                  />
                  <span>{r.concepto}</span>
                </label>
              ) : (
                r.concepto
              )}
              <Enlace href={r.enlace} className="text-xs">
                Ver origen
              </Enlace>
              {ausentes.has(r.id) ? (
                <span className="block text-xs font-medium text-aviso">
                  No aparece en el banco
                </span>
              ) : null}
            </Fila>
          </div>
        ))}
      </Panel>
    </div>
  );
  return (
    <>
      {gastosDelMes === "disponible" ? (
        <div>
          <Abrir href={abrir("gastosDelMes")}>Gastos bancarios del mes</Abrir>
        </div>
      ) : null}
      {gastosDelMes === "elegir-mes" ? (
        <p className="m-0 text-sm text-texto-3">
          Elegí un solo mes para cargar los gastos bancarios.
        </p>
      ) : null}
      {datos.control === null ? null : (
        <ControlDeSaldo control={datos.control} moneda={moneda} />
      )}
      {propuestas.length > 0 && puede ? (
        <Panel titulo="Propuestas de conciliación">
          <FormularioAbm
            accion={guardarEnCuenta.bind(null, cuentaId, consulta, {
              tipo: "propuestas",
            })}
            campos={[]}
            elegibles={{}}
            inicial={vacio}
            rutaAlCancelar={ruta}
            enviar={{
              texto: `Conciliar las ${propuestas.length} propuestas`,
              variante: "primario",
            }}
          >
            <div>
              {propuestas.map(({ lineaId, registroId }) => {
                const linea = porLinea.get(lineaId);
                const registro = porRegistro.get(registroId);
                if (linea === undefined || registro === undefined) return null;
                return (
                  <div className={cuerpo} key={lineaId}>
                    <Fila
                      fecha={linea.fecha}
                      centavos={linea.centavos}
                      moneda={linea.moneda}
                    >
                      <label className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          className="mt-1 shrink-0"
                          name="propuestas"
                          value={`${lineaId}|${registroId}`}
                          defaultChecked
                        />
                        <span>
                          {linea.descripcion}
                          <span className="block text-xs text-texto-3">
                            {registro.concepto} ·{" "}
                            {diaDePantalla(registro.fecha)}
                          </span>
                        </span>
                      </label>
                    </Fila>
                  </div>
                );
              })}
            </div>
          </FormularioAbm>
        </Panel>
      ) : null}
      {puedeAgrupar ? (
        <SeleccionConciliable
          accion={guardarEnCuenta.bind(null, cuentaId, consulta, {
            tipo: "grupo",
          })}
          ruta={ruta}
          lineas={pendientes.map(({ id, centavos }) => ({ id, centavos }))}
          hayRegistros={datos.disponibles.length > 0}
        >
          {selecciones}
        </SeleccionConciliable>
      ) : (
        selecciones
      )}
      {repetidas.length > 0 ? (
        <Panel titulo="Posibles repetidas">
          {repetidas.map((linea) => (
            <div className={cuerpo} key={linea.id}>
              <Fila
                fecha={linea.fecha}
                centavos={linea.centavos}
                moneda={linea.moneda}
              >
                {linea.descripcion}
              </Fila>
              {puede ? (
                <AccionesDeLinea
                  linea={linea}
                  cuentaId={cuentaId}
                  abrir={abrir}
                />
              ) : null}
            </div>
          ))}
        </Panel>
      ) : null}
      {datos.grupos.length > 0 ? (
        <Panel titulo="Conciliaciones">
          {datos.grupos.map((g) => (
            <article key={g.id} className={cuerpo}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="m-0 text-sm font-semibold">
                  {diaDePantalla(g.fecha)}
                </h3>
                {puede ? (
                  <Abrir href={abrir("desconciliar", g.id)}>Desconciliar</Abrir>
                ) : null}
              </div>
              {g.lineas.map((l) => (
                <Fila
                  key={l.id}
                  fecha={l.fecha}
                  moneda={l.moneda}
                  centavos={l.centavos}
                >
                  {l.descripcion}
                </Fila>
              ))}
              {g.registros.map((r) => (
                <Fila
                  key={r.id}
                  fecha={r.fecha}
                  moneda={r.moneda}
                  centavos={r.centavos}
                >
                  <Enlace href={r.enlace}>{r.concepto}</Enlace>
                </Fila>
              ))}
            </article>
          ))}
        </Panel>
      ) : null}
      {ignoradas.length > 0 ? (
        <Panel titulo="Líneas ignoradas">
          {ignoradas.map((l) => (
            <Fila
              key={l.id}
              fecha={l.fecha}
              moneda={l.moneda}
              centavos={l.centavos}
            >
              {l.descripcion} <span className="text-texto-3">· {l.motivo}</span>
            </Fila>
          ))}
        </Panel>
      ) : null}
    </>
  );
}
