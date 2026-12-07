import { describe, expect, it } from "vitest";
import { periodoDelCredito } from "../../src/dominio/egresos/exterior.ts";
import {
  armarImportacion,
  COLUMNAS_DE_IMPORTACION,
  type EgresoDeImportacion,
  filasDeImportacion,
} from "../../src/dominio/impuestos/importacion-servicios.ts";
import { armarLibroDeCompras } from "../../src/dominio/impuestos/libro-compras.ts";
import { armarLibroIvaDigital } from "../../src/dominio/impuestos/libro-iva-digital.ts";
import { posicionDeIva } from "../../src/dominio/impuestos/posicion-iva.ts";
import { armarRetenciones } from "../../src/dominio/impuestos/retenciones-sufridas.ts";

const base: EgresoDeImportacion = {
  id: "e1",
  fecha: "2026-11-10",
  periodoFiscal: "2026-11",
  fechaDePago: null,
  concepto: "Suscripción",
  numeroTexto: "INV-1",
  proveedor: "Software Ejemplo Inc.",
  importeCentavos: 2000n,
  moneda: "USD",
  cambio: { numerador: 1200n, denominador: 1n },
  desglose: [],
  comprobanteId: null,
  pais: "estados_unidos",
  cuitPais: "50000000016",
  nif: "NIF1",
  ivaForma: "vep",
  ivaFecha: "2026-11-20",
  ivaImporteCentavos: 504_000n,
  ivaCuitEntidad: null,
  ivaReferencia: "VEP 1",
  creditoCentavos: null,
};

describe("período del crédito de una factura del exterior", () => {
  it("es el mes siguiente al del comprobante", () => {
    expect(periodoDelCredito("2026-11-10", null)).toBe("2026-12");
    expect(periodoDelCredito("2026-12-31", null)).toBe("2027-01");
  });
  it("si el pago fue antes, cuenta el mes del pago", () => {
    expect(periodoDelCredito("2026-11-10", "2026-10-28")).toBe("2026-11");
    expect(periodoDelCredito("2026-11-10", "2026-11-12")).toBe("2026-12");
  });
});

describe("importación de servicios", () => {
  const filas = filasDeImportacion([base]);
  it("el crédito entra en el mes siguiente, por defecto igual al ingresado", () => {
    expect(armarImportacion(filas, "2026-11").filas).toHaveLength(0);
    const dic = armarImportacion(filas, "2026-12");
    expect(dic.filas).toHaveLength(1);
    expect(dic.creditoFiscal).toBe(504_000n);
  });
  it("el crédito editado reemplaza al ingresado; sin IVA no hay crédito", () => {
    const [editada] = filasDeImportacion([
      { ...base, creditoCentavos: 400_000n },
    ]);
    expect(editada?.creditoComputable).toBe(400_000n);
    const [sin] = filasDeImportacion([
      { ...base, ivaForma: null, ivaImporteCentavos: null },
    ]);
    expect(sin?.creditoComputable).toBe(0n);
    expect(sin?.sinIva).toBe(true);
  });
  it("la posición resta el crédito por importación", () => {
    const p = posicionDeIva(
      {
        mes: "2026-12",
        debitoFiscal: 1_000_000n,
        creditoFiscal: 100_000n,
        creditoImportacion: 504_000n,
        retencionesIva: 0n,
        percepcionesIva: 0n,
      },
      0n,
    );
    expect(p.saldoTecnico).toBe(396_000n);
  });
  it("la hoja del Excel tiene las 16 columnas del Libro IVA Digital", () => {
    expect(COLUMNAS_DE_IMPORTACION).toHaveLength(16);
    expect(COLUMNAS_DE_IMPORTACION[0]).toBe("Tipo de comprobante");
    expect(COLUMNAS_DE_IMPORTACION[15]).toContain("liquidación");
  });
  it("no entra al libro de compras ni al TXT", () => {
    const libro = armarLibroDeCompras(
      [
        {
          id: "e1",
          fecha: "2026-11-10",
          periodoFiscal: "2026-11",
          tipoComprobante: "factura_exterior",
          puntoVenta: null,
          numeroFiscal: null,
          numeroTexto: "INV-1",
          proveedor: "X",
          cuit: null,
          importeCentavos: 2000n,
          moneda: "USD",
          cambio: { numerador: 1200n, denominador: 1n },
          desglose: [],
          comprobanteId: null,
        },
      ],
      "2026-11",
    );
    expect(libro.filas).toHaveLength(0);
    expect(armarLibroIvaDigital([], libro.filas).comprasComprobantes).toBe("");
  });
  it("la percepción RG 5617 va a Ganancias y no toca el IVA", () => {
    const con = filasDeImportacion([
      {
        ...base,
        desglose: [
          {
            concepto: "percepcion_ganancias_exterior",
            jurisdiccion: null,
            centavos: 600n,
          },
        ],
      },
    ]);
    const r = armarRetenciones([], [], "2026-11", con);
    expect(r.filas).toHaveLength(1);
    expect(r.filas[0]?.tipo).toBe("ganancias");
    expect(r.filas[0]?.importe).toBe(720_000n);
    expect(r.percepcionesIva).toBe(0n);
    expect(r.retencionesIva).toBe(0n);
  });
});
