import { nombreDeJurisdiccion } from "../../casos-uso/compartido/para-pantallas.ts";
import type { ImpuestosDelMes } from "../../server/impuestos.ts";
import { Vacio } from "../_plata/piezas.tsx";
import { Enlace } from "../_ui/enlace-next.ts";
import { Aviso, dmy, Linea, Pesos, SECCION } from "./piezas.tsx";

export function PestanaIva({ datos }: { readonly datos: ImpuestosDelMes }) {
  const p = datos.posicion;
  return (
    <section className={SECCION}>
      <dl className="m-0 flex flex-col divide-y divide-borde">
        <Linea texto="Débito fiscal (IVA de las ventas)">
          <Pesos centavos={p.debitoFiscal} />
        </Linea>
        <Linea texto="Crédito fiscal (IVA de las compras)">
          <Pesos centavos={-p.creditoFiscal} />
        </Linea>
        {p.creditoImportacion === 0n ? null : (
          <Linea texto="Crédito por importación de servicios">
            <Pesos centavos={-p.creditoImportacion} />
          </Linea>
        )}
        <Linea texto="Saldo técnico" fuerte>
          <Pesos centavos={p.saldoTecnico} />
        </Linea>
        <Linea texto="Retenciones de IVA sufridas">
          <Pesos centavos={-p.retencionesIva} />
        </Linea>
        <Linea texto="Percepciones de IVA">
          <Pesos centavos={-p.percepcionesIva} />
        </Linea>
        <Linea texto="Saldo de libre disponibilidad" fuerte>
          <Pesos centavos={p.saldoLibreDisponibilidad} />
        </Linea>
        <Linea texto="Saldo a favor del mes anterior">
          <Pesos centavos={-p.saldoAFavorAnterior} />
        </Linea>
        <Linea
          texto={p.resultado >= 0n ? "IVA a pagar" : "Saldo a favor"}
          fuerte
        >
          <Pesos centavos={p.resultado >= 0n ? p.resultado : -p.resultado} />
        </Linea>
      </dl>
      {datos.configuracion.saldoDesde === null ? (
        <p className="m-0 text-xs text-texto-3">
          El saldo a favor anterior se arrastra desde el mes en que se carga el
          saldo inicial.{" "}
          <Enlace href="/configuracion/impuestos">Configurarlo</Enlace>
        </p>
      ) : null}
    </section>
  );
}

export function PestanaIibb({ datos }: { readonly datos: ImpuestosDelMes }) {
  const { iibb } = datos;
  const local = iibb.regimen === "local";
  return (
    <div className="flex flex-col gap-3">
      {iibb.faltantes.length > 0 ? (
        <Aviso>
          No se calcula Ingresos Brutos: {iibb.faltantes.join("; ")}.{" "}
          <Enlace href="/configuracion/impuestos">
            Completar en Configuración → Impuestos
          </Enlace>
        </Aviso>
      ) : null}
      {iibb.sumaDeCoeficientes !== null ? (
        <Aviso>
          Los coeficientes suman {(iibb.sumaDeCoeficientes / 100).toFixed(2)} %,
          no 100 %.
        </Aviso>
      ) : null}
      <section className={SECCION}>
        <p className="m-0 text-sm text-texto-2">
          {local ? "Régimen local" : "Convenio Multilateral"} · base imponible
          (neto de ventas): <Pesos centavos={iibb.baseTotal} />
        </p>
        {iibb.filas.length === 0 ? (
          <p className="m-0 text-texto-2">No hay jurisdicciones.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col divide-y divide-borde p-0">
            {iibb.filas.map((f) => (
              <li
                key={f.jurisdiccion ?? "sin"}
                className="flex flex-col gap-0.5 py-2"
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-medium">
                    {f.jurisdiccion === null
                      ? "Sin jurisdicción"
                      : nombreDeJurisdiccion(f.jurisdiccion)}
                    {f.sinConfigurar ? (
                      <span className="ml-2 text-xs text-texto-3">
                        no está en la configuración
                      </span>
                    ) : null}
                  </span>
                  <span>
                    Saldo <Pesos centavos={f.saldo} />
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-4 text-[13px] text-texto-3">
                  <span>
                    Base <Pesos centavos={f.base} />
                  </span>
                  {f.coeficiente === null ? null : (
                    <span>
                      Coeficiente {(f.coeficiente / 100).toFixed(2)} %
                    </span>
                  )}
                  {f.alicuota === null ? null : (
                    <span>Alícuota {(f.alicuota / 100).toFixed(2)} %</span>
                  )}
                  <span>
                    Impuesto <Pesos centavos={f.impuesto} />
                  </span>
                  <span>
                    Retenciones <Pesos centavos={f.retenciones} />
                  </span>
                  <span>
                    Percepciones <Pesos centavos={f.percepciones} />
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const TIPO = {
  iva: "IVA",
  ganancias: "Ganancias",
  iibb: "IIBB",
  suss: "SUSS",
  otra: "Otra",
  sin_detalle: "Sin detalle",
} as const;

export function PestanaRetenciones({
  datos,
}: {
  readonly datos: ImpuestosDelMes;
}) {
  const { filas, total } = datos.retenciones;
  if (filas.length === 0) {
    return <Vacio titulo="No hay retenciones ni percepciones en el mes" />;
  }
  return (
    <section className={SECCION}>
      <ul className="m-0 flex list-none flex-col divide-y divide-borde p-0">
        {filas.map((f) => (
          <li
            key={`${f.origen}${f.enlace}${f.tipo}${f.jurisdiccion}${f.certificado}`}
            className="flex flex-col gap-0.5 py-2"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="min-w-0">
                <span className="font-medium">
                  {f.origen === "retencion" ? "Retención" : "Percepción"}{" "}
                  {TIPO[f.tipo as keyof typeof TIPO] ?? f.tipo}
                  {f.jurisdiccion === null
                    ? ""
                    : ` ${nombreDeJurisdiccion(f.jurisdiccion)}`}
                </span>
                <span className="ml-2 text-texto-2">{f.contraparte}</span>
              </span>
              <Pesos centavos={f.importe} />
            </div>
            <div className="flex flex-wrap gap-x-3 text-[13px] text-texto-3">
              <span>{dmy(f.fecha)}</span>
              <Enlace href={f.enlace}>{f.comprobante}</Enlace>
              {f.certificado === null ? null : (
                <span>Certificado {f.certificado}</span>
              )}
              {f.documentoId === null ? null : (
                <a href={`/documentos/${f.documentoId}`} download>
                  PDF
                </a>
              )}
              {f.sinTipoDeCambio ? <span>sin tipo de cambio</span> : null}
            </div>
          </li>
        ))}
      </ul>
      <p className="m-0 flex justify-between border-t border-borde pt-2 font-semibold">
        <span>Total</span>
        <Pesos centavos={total} />
      </p>
    </section>
  );
}
