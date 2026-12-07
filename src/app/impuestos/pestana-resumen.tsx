import { nombreDeJurisdiccion } from "../../casos-uso/compartido/para-pantallas.ts";
import type {
  ImpuestosDelMes,
  ItemParaRevisar,
} from "../../server/impuestos.ts";
import { Enlace } from "../_ui/enlace-next.ts";
import { Aviso, Pesos, SECCION } from "./piezas.tsx";

const CONFIG = "/configuracion/impuestos";

function Grupo({
  titulo,
  items,
}: {
  readonly titulo: string;
  readonly items: readonly ItemParaRevisar[];
}) {
  if (items.length === 0) {
    return null;
  }
  return (
    <li className="flex flex-col gap-1 py-2">
      <span className="font-medium">
        {titulo} <span className="text-texto-3">({items.length})</span>
      </span>
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-sm">
        {items.slice(0, 10).map((item) => (
          <li key={`${item.enlace}${item.texto}`}>
            <Enlace href={item.enlace}>{item.texto}</Enlace>
          </li>
        ))}
        {items.length > 10 ? (
          <li className="text-texto-3">y {items.length - 10} más</li>
        ) : null}
      </ul>
    </li>
  );
}

export function PestanaResumen({ datos }: { readonly datos: ImpuestosDelMes }) {
  const { posicion, iibb, retenciones, paraRevisar: r } = datos;
  const aPagar = posicion.resultado >= 0n;
  const hayQueRevisar =
    r.facturasSinNumeracion.length +
      r.facturasSinCambio.length +
      r.egresosASinDesglose.length +
      r.importacionSinIva.length +
      r.retencionesSinDetalle.length +
      r.retencionesIibbSinJurisdiccion.length +
      r.egresosSinTipo >
    0;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 md:grid-cols-3">
        <section className={SECCION}>
          <h2 className="m-0 text-sm font-medium text-texto-2">
            {aPagar ? "IVA a pagar" : "IVA a favor"}
          </h2>
          <p className="m-0 text-[26px] leading-8 font-semibold">
            <Pesos
              centavos={aPagar ? posicion.resultado : -posicion.resultado}
            />
          </p>
          <p className="m-0 text-xs text-texto-3">
            Débito <Pesos centavos={posicion.debitoFiscal} /> · crédito{" "}
            <Pesos
              centavos={posicion.creditoFiscal + posicion.creditoImportacion}
            />
          </p>
        </section>
        <section className={SECCION}>
          <h2 className="m-0 text-sm font-medium text-texto-2">
            IIBB a pagar por jurisdicción
          </h2>
          {iibb.faltantes.length > 0 ? (
            <p className="m-0 text-sm text-texto-2">
              Falta configuración: no se calcula.{" "}
              <Enlace href={CONFIG}>Completar en Configuración</Enlace>
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {iibb.filas.map((f) => (
                <li
                  key={f.jurisdiccion ?? "sin"}
                  className="flex justify-between gap-2"
                >
                  <span className="text-texto-2">
                    {f.jurisdiccion === null
                      ? "Sin jurisdicción"
                      : nombreDeJurisdiccion(f.jurisdiccion)}
                  </span>
                  <Pesos centavos={f.saldo} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className={SECCION}>
          <h2 className="m-0 text-sm font-medium text-texto-2">
            Retenciones del mes
          </h2>
          <p className="m-0 text-[26px] leading-8 font-semibold">
            <Pesos centavos={retenciones.total} />
          </p>
          <p className="m-0 text-xs text-texto-3">
            {retenciones.filas.length} entre retenciones y percepciones
          </p>
        </section>
      </div>

      <section className={SECCION}>
        <h2 className="m-0 text-lg font-semibold">Para revisar</h2>
        {hayQueRevisar ? (
          <ul className="m-0 flex list-none flex-col divide-y divide-borde p-0">
            <Grupo
              titulo="Facturas sin letra, punto de venta o número"
              items={r.facturasSinNumeracion}
            />
            <Grupo
              titulo="Facturas en dólares sin tipo de cambio"
              items={r.facturasSinCambio}
            />
            <Grupo
              titulo="Egresos A sin desglose (no dan crédito fiscal)"
              items={r.egresosASinDesglose}
            />
            <Grupo
              titulo="Facturas del exterior sin IVA ingresado"
              items={r.importacionSinIva}
            />
            <Grupo
              titulo="Cobros con retención sin detalle"
              items={r.retencionesSinDetalle}
            />
            <Grupo
              titulo="Retenciones o percepciones de IIBB sin jurisdicción"
              items={r.retencionesIibbSinJurisdiccion}
            />
            {r.egresosSinTipo > 0 ? (
              <li className="py-2 text-sm text-texto-2">
                {r.egresosSinTipo} egresos del mes sin tipo de comprobante no
                entran al libro de compras.
              </li>
            ) : null}
          </ul>
        ) : (
          <p className="m-0 text-texto-2">Nada para revisar este mes.</p>
        )}
      </section>
      {datos.saldoAnteriorEncadenado ? null : datos.configuracion.saldoDesde ===
        null ? (
        <Aviso>
          No hay saldo a favor inicial de IVA cargado: el mes anterior se toma
          en cero. <Enlace href={CONFIG}>Configurarlo</Enlace>
        </Aviso>
      ) : null}
    </div>
  );
}
