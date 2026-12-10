import { describe, expect, it } from "vitest";
import {
  type DatosDelComprobante,
  LARGO_MAXIMO_DE_NOMBRE_DE_COMPROBANTE,
  nombreDeComprobante,
} from "../../src/dominio/documentos/nombre-de-comprobante.ts";

const FACTURA: DatosDelComprobante = {
  tipoComprobante: "factura_a",
  puntoVenta: 45,
  numeroComprobanteFiscal: 12493,
  proveedor: "Geogas S.R.L.",
  concepto: "Combustible",
  fecha: "2026-11-26",
};

describe("el nombre del documento de un egreso", () => {
  it("con número fiscal: tipo, PPPP-NNNNNNNN, proveedor y la extensión del original", () => {
    expect(nombreDeComprobante(FACTURA, "IMG_2031.JPG")).toBe(
      "Factura A 0045-00012493 Geogas S.R.L..jpg",
    );
  });

  it("sin proveedor, con número: tipo y número", () => {
    expect(nombreDeComprobante({ ...FACTURA, proveedor: null }, "f.pdf")).toBe(
      "Factura A 0045-00012493.pdf",
    );
  });

  it("sin número fiscal (o sin tipo, o sin comprobante): concepto y fecha", () => {
    const sinNumero = { ...FACTURA, numeroComprobanteFiscal: null };
    expect(nombreDeComprobante(sinNumero, "tique.png")).toBe(
      "Combustible 2026-11-26.png",
    );
    expect(
      nombreDeComprobante({ ...FACTURA, tipoComprobante: null }, "a.pdf"),
    ).toBe("Combustible 2026-11-26.pdf");
    expect(
      nombreDeComprobante(
        { ...FACTURA, tipoComprobante: "sin_comprobante" },
        "a.pdf",
      ),
    ).toBe("Combustible 2026-11-26.pdf");
  });

  it("saca los caracteres que un sistema de archivos no acepta", () => {
    expect(
      nombreDeComprobante(
        {
          ...FACTURA,
          proveedor: 'Pérez / Hijos: "SA" <norte>?*|\\',
        },
        "x.pdf",
      ),
    ).toBe("Factura A 0045-00012493 Pérez Hijos SA norte.pdf");
    expect(
      nombreDeComprobante(
        { ...FACTURA, numeroComprobanteFiscal: null, concepto: "Peaje\tA/B" },
        "x.pdf",
      ),
    ).toBe("Peaje A B 2026-11-26.pdf");
  });

  it("hasta 150 caracteres, conservando la extensión", () => {
    const largo = nombreDeComprobante(
      { ...FACTURA, proveedor: "Proveedor ".repeat(30) },
      "comprobante.xlsx",
    );
    expect(largo.length).toBeLessThanOrEqual(
      LARGO_MAXIMO_DE_NOMBRE_DE_COMPROBANTE,
    );
    expect(largo.startsWith("Factura A 0045-00012493 Proveedor")).toBe(true);
    expect(largo.endsWith(".xlsx")).toBe(true);
    expect(largo).not.toMatch(/ \.xlsx$/);
  });

  it("sin extensión en el original, sin extensión", () => {
    expect(nombreDeComprobante(FACTURA, "archivo")).toBe(
      "Factura A 0045-00012493 Geogas S.R.L.",
    );
  });
});
