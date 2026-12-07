/**
 * La sección «Detalle fiscal» de un egreso (B1): tipo de comprobante del
 * proveedor, punto de venta, número, período fiscal y el desglose del importe,
 * editable en el lugar. Los atajos completan el desglose desde el total con un
 * clic; debajo, el crédito fiscal de IVA y una alerta si la suma no cierra.
 * Un egreso sin desglose dice «sin detalle fiscal».
 */

import type { CampoAbm } from "../../../casos-uso/abm/definicion.ts";
import { EGRESOS } from "../../../casos-uso/abm/egresos.ts";
import {
  CONCEPTOS_DE_DESGLOSE,
  conceptoConJurisdiccion,
  JURISDICCIONES,
} from "../../../casos-uso/compartido/para-pantallas.ts";
import {
  FORMAS_DE_IVA_IMPORTACION,
  nombreDePais,
  PAISES_DEL_EXTERIOR,
} from "../../../dominio/egresos/exterior.ts";
import { armado } from "../../../infraestructura/arranque/armado.ts";
import { verDatosDelExterior } from "../../../server/egresos-exterior.ts";
import { Boton } from "../../_ui/boton.tsx";
import { CampoFilas, ErrorGeneral } from "../../_ui/campo-filas.tsx";
import { FormularioAbm } from "../../_ui/formulario-abm.tsx";
import { LectorDeComprobante } from "../../ia/lector-de-comprobante.tsx";
import {
  aplicarAtajoFiscal,
  guardarDatosDelExterior,
  guardarDetalleFiscal,
} from "../acciones.ts";

const CAMPOS_DEL_EXTERIOR: readonly (readonly [string, CampoAbm])[] = [
  [
    "pais",
    {
      tipo: "opcion",
      etiqueta: "País del prestador",
      opciones: PAISES_DEL_EXTERIOR,
      opcional: true,
    },
  ],
  [
    "cuitPais",
    {
      tipo: "texto",
      etiqueta: "CUIT país (tabla de ARCA, 11 dígitos)",
      opcional: true,
    },
  ],
  ["nif", { tipo: "texto", etiqueta: "NIF del prestador", opcional: true }],
  [
    "ivaForma",
    {
      tipo: "opcion",
      etiqueta: "IVA de la importación",
      opciones: FORMAS_DE_IVA_IMPORTACION,
      opcional: true,
    },
  ],
  [
    "ivaFecha",
    { tipo: "fecha", etiqueta: "Fecha de ingreso del IVA", opcional: true },
  ],
  [
    "ivaImporte",
    { tipo: "texto", etiqueta: "IVA ingresado (pesos)", opcional: true },
  ],
  [
    "ivaCuitEntidad",
    {
      tipo: "texto",
      etiqueta: "CUIT de la entidad de pago (si lo percibió el banco)",
      opcional: true,
    },
  ],
  [
    "ivaReferencia",
    {
      tipo: "texto",
      etiqueta: "Número de VEP, liquidación o resumen",
      opcional: true,
    },
  ],
  [
    "credito",
    {
      tipo: "texto",
      etiqueta: "Crédito computable (pesos; vacío: igual al IVA ingresado)",
      opcional: true,
    },
  ],
];

async function DatosDelExterior({
  egresoId,
  puedeEscribir,
}: {
  readonly egresoId: string;
  readonly puedeEscribir: boolean;
}) {
  const x = await verDatosDelExterior(egresoId);
  return (
    <section className="my-4" data-factura-exterior>
      <h3 className="mb-1 text-lg font-semibold">
        Factura del exterior: importación de servicios
      </h3>
      <p className="mb-3 text-[13px] text-texto-3">
        El IVA lo ingresa SeisM por VEP o lo percibe el banco; el crédito se
        computa el mes siguiente. Sin IVA cargado, no hay crédito fiscal.
      </p>
      {puedeEscribir ? (
        <FormularioAbm
          accion={guardarDatosDelExterior.bind(null, egresoId)}
          campos={CAMPOS_DEL_EXTERIOR}
          elegibles={{}}
          inicial={{
            escrito: {
              pais: x.pais,
              cuitPais: x.cuitPais,
              nif: x.nif,
              ivaForma: x.ivaForma,
              ivaFecha: x.ivaFecha,
              ivaImporte: x.ivaImporte,
              ivaCuitEntidad: x.ivaCuitEntidad,
              ivaReferencia: x.ivaReferencia,
              credito: x.credito,
            },
            errores: {},
          }}
          enviar={{ texto: "Guardar datos del exterior", variante: "primario" }}
          rutaAlCancelar={`/egresos/${egresoId}`}
        />
      ) : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="font-medium">País</dt>
          <dd>{nombreDePais(x.pais)}</dd>
          <dt className="font-medium">IVA ingresado</dt>
          <dd className="cifras">{x.ivaImporte === "" ? "—" : x.ivaImporte}</dd>
          <dt className="font-medium">Crédito computable</dt>
          <dd className="cifras">{x.credito === "" ? "—" : x.credito}</dd>
        </dl>
      )}
    </section>
  );
}

const ATAJOS = [
  { atajo: "factura_a_21", texto: "Factura A 21 %" },
  { atajo: "factura_a_105", texto: "Factura A 10,5 %" },
  { atajo: "sin_credito", texto: "Factura B/C o ticket" },
] as const;

export async function DetalleFiscalDelEgreso({
  egresoId,
  puedeEscribir,
}: {
  readonly egresoId: string;
  readonly puedeEscribir: boolean;
}) {
  const detalle = await armado().detalleFiscal.ver(egresoId);
  const campos = [
    "tipoComprobante",
    "puntoVenta",
    "numeroComprobanteFiscal",
    "periodoFiscal",
  ].flatMap((nombre) => {
    const campo = EGRESOS.campos[nombre as keyof typeof EGRESOS.campos];
    return [[nombre, campo] as const];
  });
  return (
    <section className="my-6" data-detalle-fiscal>
      <h2 className="mb-2 text-xl font-semibold">Detalle fiscal</h2>
      {detalle.sinDetalle ? (
        <p className="mb-3 text-texto-3" data-sin-detalle-fiscal>
          Sin detalle fiscal.
        </p>
      ) : null}
      {puedeEscribir ? (
        <LectorDeComprobante modo="detalle" egresoId={egresoId} />
      ) : null}
      {puedeEscribir && detalle.tipoComprobante !== "factura_exterior" ? (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="text-[13px] text-texto-3">
            Completar desde el total:
          </span>
          {ATAJOS.map(({ atajo, texto }) => (
            <form
              key={atajo}
              action={aplicarAtajoFiscal.bind(null, egresoId, atajo)}
            >
              <Boton variante="secundario" type="submit" data-atajo={atajo}>
                {texto}
              </Boton>
            </form>
          ))}
        </div>
      ) : null}
      {puedeEscribir ? (
        <FormularioAbm
          accion={guardarDetalleFiscal.bind(null, egresoId)}
          campos={campos}
          elegibles={{}}
          inicial={{
            escrito: {
              tipoComprobante: detalle.tipoComprobante,
              puntoVenta: detalle.puntoVenta,
              numeroComprobanteFiscal: detalle.numero,
              periodoFiscal: detalle.periodoFiscal,
            },
            errores: {},
          }}
          despuesDe={{
            periodoFiscal: (
              <>
                <CampoFilas
                  key={JSON.stringify(detalle.lineas)}
                  prefijo="linea"
                  titulo={`Desglose del importe (${detalle.moneda})`}
                  campoSelector="concepto"
                  etiquetaSelector="Concepto"
                  opciones={CONCEPTOS_DE_DESGLOSE}
                  conJurisdiccion={CONCEPTOS_DE_DESGLOSE.map(
                    ({ valor }) => valor,
                  ).filter(conceptoConJurisdiccion)}
                  jurisdicciones={JURISDICCIONES}
                  conCertificado={false}
                  agregar="Agregar línea"
                  inicial={detalle.lineas.map((linea) => ({
                    selector: linea.concepto,
                    jurisdiccion: linea.jurisdiccion,
                    importe: linea.importe,
                  }))}
                />
                <ErrorGeneral campo="desglose" />
              </>
            ),
          }}
          enviar={{ texto: "Guardar detalle fiscal", variante: "primario" }}
          rutaAlCancelar={`/egresos/${egresoId}`}
        />
      ) : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="font-medium">Tipo de comprobante</dt>
          <dd>{detalle.tipoComprobanteTexto}</dd>
          <dt className="font-medium">Punto de venta y número</dt>
          <dd>
            {detalle.puntoVenta} {detalle.numero}
          </dd>
          <dt className="font-medium">Período fiscal</dt>
          <dd>{detalle.periodoFiscal}</dd>
          {detalle.lineas.map((linea) => (
            <div
              key={`${linea.concepto}-${linea.jurisdiccion}`}
              className="contents"
            >
              <dt>
                {linea.conceptoTexto}
                {linea.jurisdiccionTexto === ""
                  ? ""
                  : ` · ${linea.jurisdiccionTexto}`}
              </dt>
              <dd className="cifras">{linea.importe}</dd>
            </div>
          ))}
        </dl>
      )}
      {detalle.tipoComprobante === "factura_exterior" ? (
        <DatosDelExterior egresoId={egresoId} puedeEscribir={puedeEscribir} />
      ) : null}
      <p className="mt-3" data-credito-fiscal>
        Crédito fiscal IVA:{" "}
        <strong className="cifras">{detalle.creditoFiscal}</strong>
      </p>
      {detalle.avisos.length === 0 ? null : (
        <p role="alert" className="mt-2 text-peligro" data-desglose-no-cierra>
          {detalle.avisos.join(" ")}
        </p>
      )}
    </section>
  );
}
