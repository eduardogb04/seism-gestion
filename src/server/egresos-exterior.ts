/**
 * Los datos de una factura del exterior (B3): país y NIF del prestador y el
 * IVA de la importación (VEP o percibido), en pesos. Viven en `egresos_exterior`
 * (una fila por egreso) y se editan desde el detalle fiscal del egreso.
 */

import type { Actor } from "../dominio/compartido/actor.ts";
import {
  crearImporte,
  formatearMonto,
  parsearImporte,
} from "../dominio/compartido/importe.ts";
import { esDiaValido } from "../dominio/compartido/reloj.ts";
import {
  esFacturaDelExterior,
  esFormaDeIvaImportacion,
  esPaisDelExterior,
} from "../dominio/egresos/exterior.ts";
import { armado } from "../infraestructura/arranque/armado.ts";

export type DatosDelExterior = {
  readonly esDelExterior: boolean;
  readonly pais: string;
  readonly cuitPais: string;
  readonly nif: string;
  readonly ivaForma: string;
  readonly ivaFecha: string;
  readonly ivaImporte: string;
  readonly ivaCuitEntidad: string;
  readonly ivaReferencia: string;
  readonly credito: string;
};

const aDia = (fecha: Date) => fecha.toISOString().slice(0, 10);
const pesos = (centavos: bigint | null | undefined) =>
  centavos == null ? "" : formatearMonto(crearImporte(centavos, "ARS"));

export async function verDatosDelExterior(
  egresoId: string,
): Promise<DatosDelExterior> {
  const { prisma } = armado();
  const egreso = await prisma.egreso.findFirst({
    where: { id: egresoId, eliminadoEn: null },
    include: { exterior: true },
  });
  const x = egreso?.exterior ?? null;
  return {
    esDelExterior: esFacturaDelExterior(egreso?.tipoComprobante ?? null),
    pais: x?.pais ?? "",
    cuitPais: x?.cuitPais ?? "",
    nif: x?.nif ?? "",
    ivaForma: x?.ivaForma ?? "",
    ivaFecha: x?.ivaFecha == null ? "" : aDia(x.ivaFecha),
    ivaImporte: pesos(x?.ivaImporteCentavos),
    ivaCuitEntidad: x?.ivaCuitEntidad ?? "",
    ivaReferencia: x?.ivaReferencia ?? "",
    credito: pesos(x?.creditoCentavos),
  };
}

type Resultado =
  | { readonly ok: true }
  | { readonly ok: false; readonly errores: Record<string, string> };

const MENSAJE_IMPORTE =
  "Escribí el importe en pesos con coma para los decimales (por ejemplo 5.040,00).";

/** Guarda los datos del exterior; lo que se corrige vuelve por campo. */
export async function guardarDatosDelExterior(
  actor: Actor,
  egresoId: string,
  escrito: Readonly<Record<string, string>>,
): Promise<Resultado> {
  const { prisma } = armado();
  const egreso = await prisma.egreso.findFirst({
    where: { id: egresoId, eliminadoEn: null },
  });
  if (egreso === null) {
    return { ok: false, errores: { _: "El egreso no existe." } };
  }
  if (!esFacturaDelExterior(egreso.tipoComprobante)) {
    return {
      ok: false,
      errores: { _: "El egreso no es una factura del exterior." },
    };
  }
  const dato = (campo: string) => (escrito[campo] ?? "").trim();
  const errores: Record<string, string> = {};
  const pais = dato("pais");
  if (pais !== "" && !esPaisDelExterior(pais)) {
    errores.pais = "Elegí un país de la lista.";
  }
  const cuitPais = dato("cuitPais").replace(/\D/g, "");
  if (dato("cuitPais") !== "" && cuitPais.length !== 11) {
    errores.cuitPais = "El CUIT país tiene 11 dígitos.";
  }
  const forma = dato("ivaForma");
  if (forma !== "" && !esFormaDeIvaImportacion(forma)) {
    errores.ivaForma = "Elegí cómo se ingresó el IVA.";
  }
  const importe = (campo: string): bigint | null => {
    const texto = dato(campo);
    if (texto === "") {
      return null;
    }
    const leido = parsearImporte(texto, "ARS");
    if (!leido.ok || leido.valor.centavos < 0n) {
      errores[campo] = MENSAJE_IMPORTE;
      return null;
    }
    return leido.valor.centavos;
  };
  const ivaImporte = importe("ivaImporte");
  const credito = importe("credito");
  const fecha = dato("ivaFecha");
  if (fecha !== "" && !esDiaValido(fecha)) {
    errores.ivaFecha = "Escribí una fecha válida.";
  }
  const cuitEntidad = dato("ivaCuitEntidad").replace(/\D/g, "");
  if (dato("ivaCuitEntidad") !== "" && cuitEntidad.length !== 11) {
    errores.ivaCuitEntidad = "El CUIT tiene 11 dígitos.";
  }
  if (forma !== "") {
    if (ivaImporte === null && !errores.ivaImporte) {
      errores.ivaImporte = "Escribí el IVA ingresado en pesos.";
    }
    if (fecha === "" && !errores.ivaFecha) {
      errores.ivaFecha = "Escribí la fecha de ingreso del IVA.";
    }
  }
  if (Object.keys(errores).length > 0) {
    return { ok: false, errores };
  }
  const sinIva = forma === "";
  const datos = {
    pais: pais === "" ? null : pais,
    cuitPais: cuitPais === "" ? null : cuitPais,
    nif: dato("nif") === "" ? null : dato("nif").slice(0, 40),
    ivaForma: sinIva ? null : forma,
    ivaFecha: sinIva ? null : new Date(`${fecha}T00:00:00.000Z`),
    ivaImporteCentavos: sinIva ? null : ivaImporte,
    ivaCuitEntidad: sinIva || cuitEntidad === "" ? null : cuitEntidad,
    ivaReferencia:
      sinIva || dato("ivaReferencia") === ""
        ? null
        : dato("ivaReferencia").slice(0, 80),
    // El crédito computable es, por defecto, el IVA ingresado.
    creditoCentavos: sinIva ? null : (credito ?? ivaImporte),
    actualizadoEn: new Date(),
    actualizadoPor: actor as object,
  };
  await prisma.egresoExterior.upsert({
    where: { egresoId },
    create: { egresoId, ...datos },
    update: datos,
  });
  return { ok: true };
}
