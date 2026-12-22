/**
 * La sección *Facturas* de la pantalla de un servicio (F2-06, ADR 0036): la
 * tabla, con la más nueva arriba, y la carga (`?factura=1`) y la anulación
 * (`?anularFactura=<id>`) como ventanas sobre esta misma pantalla. Se carga el
 * importe sin IVA; el IVA y el total salen calculados, en el listado y al lado
 * de los campos mientras se escribe. Cada fila trae lo cobrado, lo retenido y el
 * saldo (F2-07, ADR 0037), y desde ahí se cobra. Cargar la factura es una
 * acción del panel; acá solo se abre su ventana (`?factura=1`). El resto de
 * cada comprobante se ve en su pantalla, a la que lleva el número.
 */

import { ACEPTA } from "../../../casos-uso/documentos/documentos.ts";
import type { FacturaListada } from "../../../casos-uso/servicios/facturas.ts";
import { pantallaDeCodigo } from "../../../casos-uso/sesion/errores.ts";
import { armado } from "../../../infraestructura/arranque/armado.ts";
import { clasesDeBoton } from "../../_ui/boton.tsx";
import { Enlace } from "../../_ui/enlace-next.ts";
import { ErrorEnPantalla } from "../../_ui/error-en-pantalla.tsx";
import { FormularioAbm } from "../../_ui/formulario-abm.tsx";
import { Ventana } from "../../_ui/ventana.tsx";
import {
  anularFactura,
  cargarAnticipo,
  cargarFactura,
  guardarCambioDeFactura,
} from "../acciones.ts";
import { Parte } from "./_molde/parte.tsx";
import { VentanaDelCambio } from "./cambio-del-comprobante.tsx";
import {
  CambioAutomatico,
  VencimientoALosTreintaDias,
} from "./campos-de-factura.tsx";
import { VentanasDeCobro } from "./cobros.tsx";
import { FacturasYCobros } from "./facturas-y-cobros.tsx";
import { IvaEnVivo } from "./iva-en-vivo.tsx";

/** El importe y la moneda que trae el enlace «Emitir factura por este hito»; lo que no tiene la forma esperada se ignora. */
function importeDeHito(
  parametros: Readonly<Record<string, string | string[] | undefined>>,
): { readonly importe: string; readonly moneda: string } | undefined {
  const { importe, moneda } = parametros;
  return typeof importe === "string" &&
    /^\d{1,3}(\.\d{3})*,\d{2}$|^\d+,\d{2}$/.test(importe) &&
    (moneda === "ARS" || moneda === "USD")
    ? { importe, moneda }
    : undefined;
}

async function VentanaDeCarga({
  servicioId,
  rutaAlCerrar,
  anticipo,
  deHito,
}: {
  readonly servicioId: string;
  readonly rutaAlCerrar: string;
  readonly anticipo: boolean;
  /** H1: «Emitir factura por este hito» trae el importe y la moneda del hito; la persona los puede cambiar. */
  readonly deHito?:
    | { readonly importe: string; readonly moneda: string }
    | undefined;
}) {
  const formulario = await armado().facturas.formulario(servicioId, anticipo);
  const { campos, interno } = formulario;
  const escrito =
    deHito === undefined
      ? formulario.escrito
      : {
          ...formulario.escrito,
          importe: deHito.importe,
          importeMoneda: deHito.moneda,
        };
  return (
    <Ventana
      titulo={
        anticipo
          ? interno
            ? "Anticipo (comprobante interno)"
            : "Facturar anticipo"
          : interno
            ? "Nuevo comprobante interno"
            : "Nueva factura"
      }
      rutaAlCerrar={rutaAlCerrar}
    >
      <FormularioAbm
        accion={(anticipo ? cargarAnticipo : cargarFactura).bind(
          null,
          servicioId,
        )}
        campos={campos.filter(([n]) => n !== "alicuota" && n !== "cambio")}
        elegibles={{}}
        inicial={{ escrito, errores: {} }}
        despuesDe={{
          fecha: <VencimientoALosTreintaDias />,
          importe: (
            <>
              {interno ? null : <IvaEnVivo />}
              <CambioAutomatico />
            </>
          ),
        }}
        archivo={{
          nombre: "archivo",
          etiqueta: "Documento (opcional)",
          accept: ACEPTA,
        }}
        enviar={{ texto: "Cargar", variante: "primario" }}
        rutaAlCancelar={rutaAlCerrar}
      />
    </Ventana>
  );
}

function VentanaDeAnulacion({
  servicioId,
  factura,
  rutaAlCerrar,
}: {
  readonly servicioId: string;
  readonly factura: FacturaListada | undefined;
  readonly rutaAlCerrar: string;
}) {
  return (
    <Ventana
      titulo={
        factura === undefined
          ? "Anular factura"
          : factura.interno
            ? `¿Anular el comprobante ${factura.numero}?`
            : `¿Anular la factura ${factura.numero}?`
      }
      rutaAlCerrar={rutaAlCerrar}
    >
      {factura === undefined ? (
        <ErrorEnPantalla error={pantallaDeCodigo("DOM-0009")} />
      ) : (
        <>
          <p className="mb-4">
            Confirmá que anulás{" "}
            {factura.interno ? "el comprobante" : "la factura"} {factura.numero}
            . Su número queda libre.
          </p>
          <FormularioAbm
            accion={anularFactura.bind(null, servicioId, factura.id)}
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

export async function Facturas({
  enSeccion,
  servicioId,
  ruta,
  puedeFacturar,
  puedeCobrar,
  parametros,
  sinFilasNoSeDibuja,
  ofrecerAnticipo = false,
}: {
  /** Dentro de una `Seccion` del molde: sin título propio. */
  readonly enSeccion?: boolean;
  readonly servicioId: string;
  readonly ruta: string;
  /** Anular o cambiar una factura y abrir la ventana de la nueva: la etapa admite la carga `factura`. */
  readonly puedeFacturar: boolean;
  /** Cobrar y anular un cobro: la etapa admite la carga `cobro`. */
  readonly puedeCobrar: boolean;
  readonly parametros: Readonly<Record<string, string | string[] | undefined>>;
  /** La etapa no ofrece cargar facturas: sin ninguna, la sección no se dibuja. */
  readonly sinFilasNoSeDibuja: boolean;
  /** Adjudicado o en ejecución: se ofrece cargar un anticipo, sin importar la modalidad. */
  readonly ofrecerAnticipo?: boolean;
}) {
  const facturas = await armado().facturas.listar(servicioId);
  if (sinFilasNoSeDibuja && facturas.length === 0 && !ofrecerAnticipo) {
    return null;
  }
  const { cobros } = armado();
  const cobranza = await cobros.cobranza(servicioId);
  const pie = await cobros.totalesDeFacturas(servicioId);
  const aAnular = parametros.anularFactura;
  const aCambiar = parametros.cambioFactura;
  const facturaACambiar = facturas.find(({ id }) => id === aCambiar);
  return (
    <Parte enSeccion={enSeccion} titulo="Facturas">
      {ofrecerAnticipo ? (
        <div className="mb-2">
          <Enlace
            href={`${ruta}?anticipo=1`}
            scroll={false}
            className={clasesDeBoton("secundario", "h-8 px-2.5 text-[13px]")}
            data-carga="anticipo"
          >
            Anticipo
          </Enlace>
        </div>
      ) : null}
      {facturas.length === 0 ? (
        enSeccion ? (
          <p className="m-0 text-[13px] text-texto-3">
            {puedeFacturar
              ? "Todavía no hay facturas. Emití la primera cuando tengas el remito conformado."
              : "No se emitieron facturas."}
          </p>
        ) : (
          <p>Todavía no hay facturas cargadas.</p>
        )
      ) : (
        <FacturasYCobros
          facturas={facturas}
          cobranza={cobranza}
          totales={pie.totales}
          saldos={pie.saldos}
          ruta={ruta}
          puedeFacturar={puedeFacturar}
          puedeCobrar={puedeCobrar}
        />
      )}
      <VentanasDeCobro
        servicioId={servicioId}
        ruta={ruta}
        puedeEscribir={puedeCobrar}
        parametros={parametros}
        cobranza={cobranza}
      />
      {puedeFacturar && typeof parametros.factura === "string" ? (
        <VentanaDeCarga
          servicioId={servicioId}
          rutaAlCerrar={ruta}
          anticipo={false}
          {...(importeDeHito(parametros) === undefined
            ? {}
            : { deHito: importeDeHito(parametros) })}
        />
      ) : null}
      {ofrecerAnticipo && typeof parametros.anticipo === "string" ? (
        <VentanaDeCarga servicioId={servicioId} rutaAlCerrar={ruta} anticipo />
      ) : null}
      {puedeFacturar && typeof aCambiar === "string" ? (
        <VentanaDelCambio
          que={`la factura ${facturaACambiar?.numero ?? ""}`}
          formulario={
            facturaACambiar === undefined
              ? undefined
              : await armado().facturas.formularioDeCambio(facturaACambiar.id)
          }
          accion={guardarCambioDeFactura.bind(null, servicioId, aCambiar)}
          rutaAlCerrar={ruta}
        />
      ) : null}
      {puedeFacturar && typeof aAnular === "string" ? (
        <VentanaDeAnulacion
          servicioId={servicioId}
          factura={facturas.find(({ id }) => id === aAnular)}
          rutaAlCerrar={ruta}
        />
      ) : null}
    </Parte>
  );
}
