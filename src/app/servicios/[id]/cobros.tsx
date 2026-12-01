/**
 * Los cobros de las facturas de un servicio (F2-07, ADR 0037): por cada factura
 * con cobros, su tabla; y cobrar (`?cobrar=<factura>`) y anular un cobro
 * (`?anularCobro=<id>`) como ventanas sobre la pantalla del servicio.
 */

import type {
  CobranzaDeFactura,
  CobroVisible,
} from "../../../casos-uso/servicios/cobros.ts";
import { pantallaDeCodigo } from "../../../casos-uso/sesion/errores.ts";
import { clasesDeBoton } from "../../_ui/boton.tsx";
import { EnlaceDeDescarga } from "../../_ui/enlace-de-descarga.tsx";
import { Enlace } from "../../_ui/enlace-next.ts";
import { ErrorEnPantalla } from "../../_ui/error-en-pantalla.tsx";
import { FormularioAbm } from "../../_ui/formulario-abm.tsx";
import { Tabla } from "../../_ui/tabla.tsx";
import { Ventana } from "../../_ui/ventana.tsx";
import { VentanaDeCobro } from "../../_ui/ventana-de-movimiento.tsx";
import { anularCobro } from "../acciones.ts";

const CABECERAS = [
  "Fecha del cobro",
  "Días desde la factura",
  "Importe cobrado",
  "Retención",
  "Cuenta",
  "Entró a la cuenta",
  "Tipo de cambio",
  "Observaciones",
  "Cargó",
  "Orden de pago",
];

function VentanaDeAnulacion({
  servicioId,
  cobro,
  rutaAlCerrar,
}: {
  readonly servicioId: string;
  readonly cobro: CobroVisible | undefined;
  readonly rutaAlCerrar: string;
}) {
  return (
    <Ventana titulo="¿Anular este cobro?" rutaAlCerrar={rutaAlCerrar}>
      {cobro === undefined ? (
        <ErrorEnPantalla error={pantallaDeCodigo("DOM-0009")} />
      ) : (
        <>
          <p className="mb-4">
            Confirmá que anulás el cobro del {cobro.fecha} por {cobro.importe}:
            el saldo de la factura vuelve.
          </p>
          <FormularioAbm
            accion={anularCobro.bind(null, servicioId, cobro.id)}
            campos={[]}
            elegibles={{}}
            inicial={{ escrito: {}, errores: {} }}
            enviar={{ texto: "Confirmar anulación", variante: "peligro" }}
            rutaAlCancelar={rutaAlCerrar}
          />
        </>
      )}
    </Ventana>
  );
}

/** Los cobros de una factura; con `rutaParaAnular`, cada uno ofrece anularse (una ventana sobre esa pantalla). */
export function TablaDeCobros({
  cobros,
  rutaParaAnular,
}: {
  readonly cobros: readonly CobroVisible[];
  readonly rutaParaAnular: string | null;
}) {
  return (
    <Tabla
      cabeceras={
        rutaParaAnular === null ? CABECERAS : [...CABECERAS, "Acciones"]
      }
    >
      {cobros.map((cobro) => (
        <tr key={cobro.id}>
          <td>{cobro.fecha}</td>
          <td>{cobro.dias}</td>
          <td>{cobro.importe}</td>
          <td>
            {cobro.retencion}
            {cobro.retencionSinDetalle ? " (sin detalle)" : ""}
            {cobro.retenciones.map((retencion) => (
              <p
                key={`${retencion.tipo}-${retencion.certificado}-${retencion.importe}`}
              >
                {retencion.tipo} {retencion.importe}
                {retencion.certificado === ""
                  ? ""
                  : ` · cert. ${retencion.certificado}`}
                {retencion.documento === null ? null : (
                  <>
                    {" "}
                    <EnlaceDeDescarga {...retencion.documento} />
                  </>
                )}
              </p>
            ))}
          </td>
          <td>{cobro.cuenta}</td>
          <td>{cobro.entrada}</td>
          <td>{cobro.cambio}</td>
          <td className="whitespace-pre-line">{cobro.observaciones}</td>
          <td>{cobro.quien}</td>
          <td>
            {cobro.ordenPagoNumero}
            {cobro.ordenPagoDocumento === null ? null : (
              <p>
                <EnlaceDeDescarga {...cobro.ordenPagoDocumento} />
              </p>
            )}
          </td>
          {rutaParaAnular === null ? null : (
            <td>
              <Enlace
                href={`${rutaParaAnular}?anularCobro=${cobro.id}`}
                scroll={false}
                className={clasesDeBoton("peligro")}
              >
                Anular cobro
              </Enlace>
            </td>
          )}
        </tr>
      ))}
    </Tabla>
  );
}

/** Las ventanas de cobrar (`?cobrar=<factura>`) y de anular un cobro (`?anularCobro=<id>`) sobre la pantalla del servicio. */
export function VentanasDeCobro({
  servicioId,
  ruta,
  puedeEscribir,
  parametros,
  cobranza,
}: {
  readonly servicioId: string;
  readonly ruta: string;
  readonly puedeEscribir: boolean;
  readonly parametros: Readonly<Record<string, string | string[] | undefined>>;
  readonly cobranza: readonly CobranzaDeFactura[];
}) {
  const aCobrar = parametros.cobrar;
  const aAnular = parametros.anularCobro;
  return (
    <>
      {puedeEscribir && typeof aCobrar === "string" ? (
        <VentanaDeCobro facturaId={aCobrar} rutaAlCerrar={ruta} />
      ) : null}
      {puedeEscribir && typeof aAnular === "string" ? (
        <VentanaDeAnulacion
          servicioId={servicioId}
          cobro={cobranza
            .flatMap(({ cobros }) => cobros)
            .find(({ id }) => id === aAnular)}
          rutaAlCerrar={ruta}
        />
      ) : null}
    </>
  );
}
