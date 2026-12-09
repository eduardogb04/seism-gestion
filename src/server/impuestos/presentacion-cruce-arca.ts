import { nombreDeTipoDeComprobanteEgreso } from "../../dominio/egresos/desglose.ts";
import {
  deducirDesglose,
  type LineaArca,
  numeroArcaConGuion,
} from "../../dominio/impuestos/cruce-arca.ts";

export function comprobanteArca(
  tipo: string | null,
  puntoVenta: number,
  numero: number,
) {
  const nombre = tipo
    ? nombreDeTipoDeComprobanteEgreso(tipo).replace(/^Factura /, "Fact. ")
    : "Tipo desconocido";
  return `${nombre} ${numeroArcaConGuion(puntoVenta, numero)}`;
}

export function prepararCompraArca(linea: LineaArca) {
  const desglose = deducirDesglose(linea);
  const filas = desglose.ok ? desglose.filas : [];
  const iva = filas.find(({ concepto }) => concepto.startsWith("iva_"));
  return {
    comprobante: comprobanteArca(linea.tipo, linea.puntoVenta, linea.numero),
    alicuota: iva ? `${iva.concepto.slice(4).replace("105", "10,5")} %` : null,
    otros: filas.find(({ concepto }) => concepto === "otros")?.centavos ?? 0n,
  };
}
