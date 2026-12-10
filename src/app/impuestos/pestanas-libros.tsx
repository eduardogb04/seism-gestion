import type { ImpuestosDelMes } from "../../server/impuestos.ts";
import { montoDe } from "../_plata/importes-escritos.ts";
import { Vacio } from "../_plata/piezas.tsx";
import { Enlace } from "../_ui/enlace-next.ts";
import { dmy, Pesos, SECCION } from "./piezas.tsx";

const TIPOS = {
  factura: "Factura",
  nota_debito: "Nota de débito",
  nota_credito: "Nota de crédito",
} as const;

const Secundario = ({ children }: { readonly children: React.ReactNode }) => (
  <span className="text-[13px] text-texto-3">{children}</span>
);

export function PestanaVentas({ datos }: { readonly datos: ImpuestosDelMes }) {
  const { filas, totales } = datos.ventas;
  if (filas.length === 0) {
    return <Vacio titulo="No hay ventas en el mes" />;
  }
  return (
    <section className={SECCION}>
      <ul className="m-0 flex list-none flex-col divide-y divide-borde p-0">
        {filas.map((f) => (
          <li key={f.id} className="flex flex-col gap-0.5 py-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="min-w-0">
                <Enlace href={`/servicios/facturas/${f.id}`}>
                  {TIPOS[f.tipo]} {f.numero}
                </Enlace>
                <span className="ml-2 text-texto-2">{f.cliente}</span>
              </span>
              <Pesos centavos={f.total} />
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <Secundario>
                {dmy(f.fecha)} · CUIT {f.cuit || "—"}
                {f.moneda !== "ARS" && f.cambio !== null
                  ? ` · ${f.moneda} a ${(Number(f.cambio.numerador) / Number(f.cambio.denominador)).toFixed(2)}`
                  : ""}
                {f.sinTipoDeCambio ? " · sin tipo de cambio" : ""}
                {f.sinNumeracion ? " · sin numeración fiscal" : ""}
              </Secundario>
              <Secundario>
                Neto <Pesos centavos={f.netoGravado + f.noGravado + f.exento} />{" "}
                · IVA {f.alicuotaMilesimas / 10} % <Pesos centavos={f.iva} />
              </Secundario>
            </div>
          </li>
        ))}
      </ul>
      <dl className="m-0 grid gap-1 border-t border-borde pt-2 font-semibold">
        <div className="flex justify-between">
          <dt>Neto gravado</dt>
          <dd className="m-0">
            <Pesos centavos={totales.netoGravado} />
          </dd>
        </div>
        <div className="flex justify-between">
          <dt>No gravado / exento</dt>
          <dd className="m-0">
            <Pesos centavos={totales.noGravado + totales.exento} />
          </dd>
        </div>
        <div className="flex justify-between">
          <dt>IVA (débito fiscal)</dt>
          <dd className="m-0">
            <Pesos centavos={totales.iva} />
          </dd>
        </div>
        <div className="flex justify-between">
          <dt>Total</dt>
          <dd className="m-0">
            <Pesos centavos={totales.total} />
          </dd>
        </div>
      </dl>
    </section>
  );
}

/** Las facturas del exterior que computan su crédito este mes (B3): aparte del libro de compras. */
function BloqueImportacion({ datos }: { readonly datos: ImpuestosDelMes }) {
  const { filas, creditoFiscal } = datos.importacion;
  if (filas.length === 0) {
    return null;
  }
  return (
    <section className={SECCION} data-importacion-servicios>
      <h2 className="m-0 text-lg font-semibold">Importación de servicios</h2>
      <p className="m-0 text-[13px] text-texto-3">
        Facturas del exterior: el crédito se computa el mes siguiente y no va en
        el TXT del Libro IVA Digital.
      </p>
      <ul className="m-0 flex list-none flex-col divide-y divide-borde p-0">
        {filas.map((f) => (
          <li key={f.id} className="flex flex-col gap-0.5 py-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="min-w-0">
                <Enlace href={`/egresos/${f.id}`}>
                  {f.numero || f.descripcion}
                </Enlace>
                <span className="ml-2 text-texto-2">{f.proveedor}</span>
                {f.sinIva ? (
                  <span className="ml-2 rounded-full bg-peligro-suave px-2 py-0.5 text-xs text-peligro">
                    falta el VEP o la percepción
                  </span>
                ) : null}
              </span>
              <span className="cifras whitespace-nowrap">
                {f.moneda} {montoDe(f.montoOriginal)}
              </span>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <Secundario>
                {dmy(f.fecha)} · país {f.cuitPais || "sin CUIT país"}
              </Secundario>
              <Secundario>
                IVA ingresado <Pesos centavos={f.montoIngresado} /> · crédito{" "}
                <Pesos centavos={f.creditoComputable} />
              </Secundario>
            </div>
          </li>
        ))}
      </ul>
      <p className="m-0 flex justify-between border-t border-borde pt-2 font-semibold">
        <span>Crédito por importación de servicios</span>
        <Pesos centavos={creditoFiscal} />
      </p>
    </section>
  );
}

export function PestanaCompras({ datos }: { readonly datos: ImpuestosDelMes }) {
  const { filas } = datos.compras;
  if (
    filas.length === 0 &&
    datos.importacion.filas.length === 0 &&
    datos.ley25413Centavos === 0n
  ) {
    return <Vacio titulo="No hay compras con comprobante en el mes" />;
  }
  return (
    <>
      {filas.length === 0 ? null : <LibroDeCompras datos={datos} />}
      <BloqueImportacion datos={datos} />
      {datos.ley25413Centavos === 0n ? null : (
        <section className={SECCION}>
          <h2 className="m-0 text-base font-semibold">
            Impuesto a los débitos y créditos
          </h2>
          <p className="m-0 text-sm">
            Total del mes <Pesos centavos={datos.ley25413Centavos} /> ·
            Computable a cuenta de Ganancias (33 %){" "}
            <Pesos centavos={datos.ley25413Computable} />
          </p>
          <Secundario>
            Alícuota general 0,6 %. A verificar con el contador.
          </Secundario>
        </section>
      )}
    </>
  );
}

function LibroDeCompras({ datos }: { readonly datos: ImpuestosDelMes }) {
  const { filas, totales } = datos.compras;
  // 5 % y 2,5 % solo aparecen si alguna compra del período las tiene.
  const con5 = filas.some((f) => f.neto5 !== 0n || f.iva5 !== 0n);
  const con25 = filas.some((f) => f.neto25 !== 0n || f.iva25 !== 0n);
  const iva5 = filas.reduce((s, f) => s + f.iva5, 0n);
  const iva25 = filas.reduce((s, f) => s + f.iva25, 0n);
  return (
    <section className={SECCION}>
      <ul className="m-0 flex list-none flex-col divide-y divide-borde p-0">
        {filas.map((f) => (
          <li key={f.id} className="flex flex-col gap-0.5 py-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="min-w-0">
                <Enlace href={`/egresos/${f.id}`}>
                  {f.tipo.replaceAll("_", " ").toUpperCase()} {f.numero}
                </Enlace>
                <span className="ml-2 text-texto-2">{f.proveedor}</span>
                {f.sinDetalle ? (
                  <span className="ml-2 rounded-full bg-peligro-suave px-2 py-0.5 text-xs text-peligro">
                    sin detalle
                  </span>
                ) : null}
              </span>
              <Pesos centavos={f.total} />
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <Secundario>
                {dmy(f.fecha)} · CUIT {f.cuit || "—"}
                {f.sinTipoDeCambio ? " · sin tipo de cambio" : ""}
              </Secundario>
              <Secundario>
                Crédito fiscal <Pesos centavos={f.creditoFiscal} />
                {f.percepcionIva + f.percepcionIibb !== 0n ? (
                  <>
                    {" "}
                    · percepciones{" "}
                    <Pesos centavos={f.percepcionIva + f.percepcionIibb} />
                  </>
                ) : null}
              </Secundario>
            </div>
            {f.neto5 !== 0n ||
            f.iva5 !== 0n ||
            f.neto25 !== 0n ||
            f.iva25 !== 0n ? (
              <Secundario>
                {f.neto5 !== 0n || f.iva5 !== 0n ? (
                  <>
                    Neto 5 % <Pesos centavos={f.neto5} /> · IVA 5 %{" "}
                    <Pesos centavos={f.iva5} />
                  </>
                ) : null}
                {(f.neto5 !== 0n || f.iva5 !== 0n) &&
                (f.neto25 !== 0n || f.iva25 !== 0n)
                  ? " · "
                  : null}
                {f.neto25 !== 0n || f.iva25 !== 0n ? (
                  <>
                    Neto 2,5 % <Pesos centavos={f.neto25} /> · IVA 2,5 %{" "}
                    <Pesos centavos={f.iva25} />
                  </>
                ) : null}
              </Secundario>
            ) : null}
          </li>
        ))}
      </ul>
      <dl className="m-0 grid gap-1 border-t border-borde pt-2 font-semibold">
        <div className="flex justify-between">
          <dt>Neto gravado</dt>
          <dd className="m-0">
            <Pesos centavos={totales.neto} />
          </dd>
        </div>
        <div className="flex justify-between">
          <dt>IVA (crédito fiscal)</dt>
          <dd className="m-0">
            <Pesos centavos={totales.creditoFiscal} />
          </dd>
        </div>
        {con5 ? (
          <div className="flex justify-between font-normal">
            <dt>de IVA 5 %</dt>
            <dd className="m-0">
              <Pesos centavos={iva5} />
            </dd>
          </div>
        ) : null}
        {con25 ? (
          <div className="flex justify-between font-normal">
            <dt>de IVA 2,5 %</dt>
            <dd className="m-0">
              <Pesos centavos={iva25} />
            </dd>
          </div>
        ) : null}
        <div className="flex justify-between">
          <dt>Percepciones (IVA e IIBB)</dt>
          <dd className="m-0">
            <Pesos centavos={totales.percepcionIva + totales.percepcionIibb} />
          </dd>
        </div>
        <div className="flex justify-between">
          <dt>Total</dt>
          <dd className="m-0">
            <Pesos centavos={totales.total} />
          </dd>
        </div>
      </dl>
    </section>
  );
}
