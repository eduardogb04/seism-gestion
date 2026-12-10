import type { CampoAbm } from "../../../../casos-uso/abm/definicion.ts";
import { nombreDeConcepto } from "../../../../casos-uso/compartido/para-pantallas.ts";
import { textoDelPeriodo } from "../../../../casos-uso/compartido/periodo.ts";
import type { GastoPropuesto } from "../../../../dominio/bancos/gastos-bancarios.ts";
import { armado } from "../../../../infraestructura/arranque/armado.ts";
import { verGastosDelMes } from "../../../../server/bancos/gastos-del-mes.ts";
import { FormularioAbm } from "../../../_ui/formulario-abm.tsx";
import { Ventana } from "../../../_ui/ventana.tsx";
import { confirmarGastosDelMes } from "./acciones.ts";
import { Cifra, diaDePantalla, Panel } from "./presentacion.tsx";

function TarjetaGasto({
  titulo,
  gasto,
  moneda,
}: {
  readonly titulo: string;
  readonly gasto: GastoPropuesto | { error: string } | null;
  readonly moneda: string;
}) {
  return (
    <Panel titulo={titulo}>
      {gasto === null ? (
        <p className="m-0 text-sm text-texto-3">Sin líneas para este egreso.</p>
      ) : "error" in gasto ? (
        <p className="m-0 text-sm text-aviso">{gasto.error}</p>
      ) : (
        <>
          <dl className="m-0 grid gap-1 text-sm">
            {gasto.desglose.map(({ concepto, centavos, jurisdiccion }) => (
              <div
                key={concepto}
                className="flex flex-wrap justify-between gap-x-3"
              >
                <dt>
                  {nombreDeConcepto(concepto)}
                  {jurisdiccion ? ` (${jurisdiccion})` : ""}
                </dt>
                <dd className="m-0">
                  <Cifra centavos={centavos} moneda={moneda} />
                </dd>
              </div>
            ))}
            <div className="flex flex-wrap justify-between gap-x-3 border-t border-borde pt-2 font-semibold">
              <dt>Total</dt>
              <dd className="m-0">
                <Cifra centavos={gasto.total} moneda={moneda} />
              </dd>
            </div>
          </dl>
          <details className="text-sm">
            <summary className="cursor-pointer">
              {gasto.lineas.length}{" "}
              {gasto.lineas.length === 1 ? "línea" : "líneas"} en{" "}
              {gasto.porDia.length} {gasto.porDia.length === 1 ? "día" : "días"}
            </summary>
            <ul className="m-0 list-none divide-y divide-borde p-0">
              {gasto.lineas.map((linea) => (
                <li
                  key={linea.id}
                  className="flex flex-wrap justify-between gap-x-3 py-2"
                >
                  <span className="min-w-0 wrap-anywhere">
                    {diaDePantalla(linea.fecha)} · {linea.descripcion}
                  </span>
                  <Cifra centavos={-linea.importeCentavos} moneda={moneda} />
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </Panel>
  );
}

const CENTRO: CampoAbm = {
  tipo: "relacion",
  etiqueta: "Centro de costo",
  entidad: "CentroCosto",
  mostrar: "nombre",
  obligatoria: true,
};

export async function VentanaGastosDelMes({
  cuentaId,
  mes,
  consulta,
}: {
  readonly cuentaId: string;
  readonly mes: string;
  readonly consulta: string;
}) {
  const datos = await verGastosDelMes(cuentaId, mes);
  const ruta = `/catalogo/cuentas/${cuentaId}?${consulta}`;
  const titulo = "Gastos bancarios del mes";
  const nombreMes = textoDelPeriodo({ desde: mes, hasta: mes }).toLowerCase();
  const hayResumen = datos.resumen !== null && "desglose" in datos.resumen;
  const cantidad = Number(hayResumen) + Number(datos.impuestos !== null);
  const faltanDatosDelBanco =
    hayResumen && datos.proveedorAsignado && !datos.proveedor?.cuit;
  const mostrarFormulario = cantidad > 0 && !faltanDatosDelBanco;
  const prisma = armado().prisma;
  const [centros, proveedores] = mostrarFormulario
    ? await Promise.all([
        prisma.centroCosto.findMany({
          where: { activo: true, eliminadoEn: null },
          orderBy: { nombre: "asc" },
          select: { id: true, nombre: true },
        }),
        datos.proveedorAsignado
          ? []
          : prisma.proveedor.findMany({
              where: { eliminadoEn: null },
              orderBy: { razonSocial: "asc" },
              select: { id: true, razonSocial: true, cuit: true },
            }),
      ])
    : [[], []];
  const campos: [string, CampoAbm][] = [["centroCostoId", CENTRO]];
  if (!datos.proveedorAsignado) {
    campos.unshift([
      "proveedorId",
      {
        tipo: "relacion",
        etiqueta: "Banco (proveedor)",
        entidad: "Proveedor",
        mostrar: "razonSocial",
        ...(hayResumen ? { obligatoria: true } : {}),
      },
    ]);
  }
  return (
    <Ventana titulo={titulo} rutaAlCerrar={ruta}>
      <div className="flex min-w-0 flex-col gap-3">
        {datos.resumen === null && datos.impuestos === null ? (
          <p className="m-0">
            No hay gastos bancarios pendientes en {nombreMes}.
          </p>
        ) : (
          <>
            <p className="m-0 text-sm text-texto-3">{nombreMes}</p>
            <TarjetaGasto
              titulo="Resumen bancario"
              gasto={datos.resumen}
              moneda={datos.moneda}
            />
            <TarjetaGasto
              titulo="Impuestos bancarios"
              gasto={datos.impuestos}
              moneda={datos.moneda}
            />
          </>
        )}
        {datos.yaCreados.length > 0 ? (
          <div className="rounded-control bg-aviso-suave p-3 text-sm text-aviso">
            <p className="m-0 font-semibold">Egresos ya creados para el mes</p>
            <ul className="m-0 list-disc pl-5">
              {datos.yaCreados.map((concepto) => (
                <li key={concepto} className="wrap-anywhere">
                  {concepto}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {datos.noReconocidas.length === 0 ? null : (
          <p className="m-0 text-sm text-texto-3">
            {datos.noReconocidas.length === 1
              ? "1 línea no reconocida queda para cargar a mano"
              : `${datos.noReconocidas.length} líneas no reconocidas quedan para cargar a mano`}
          </p>
        )}
        {faltanDatosDelBanco ? (
          <p className="m-0 text-sm text-aviso">
            Elegí el banco como proveedor, con CUIT, en la edición de la cuenta.
          </p>
        ) : null}
        {mostrarFormulario ? (
          <FormularioAbm
            accion={confirmarGastosDelMes.bind(null, cuentaId, mes, consulta)}
            campos={campos}
            elegibles={{
              centroCostoId: centros.map(({ id, nombre }) => ({
                valor: id,
                texto: nombre,
              })),
              proveedorId: proveedores.map(({ id, razonSocial, cuit }) => ({
                valor: id,
                texto: cuit ? `${razonSocial} · ${cuit}` : razonSocial,
              })),
            }}
            inicial={{
              escrito: {
                centroCostoId: datos.centroCostoId ?? "",
                proveedorId: datos.proveedor?.id ?? "",
              },
              errores: {},
            }}
            enviar={{
              texto:
                cantidad === 1
                  ? "Crear el egreso"
                  : `Crear los ${cantidad} egresos`,
              variante: "primario",
            }}
            rutaAlCancelar={ruta}
          />
        ) : null}
      </div>
    </Ventana>
  );
}
