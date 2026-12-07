import { describe, expect, it } from "vitest";
import { crearCorreoDoble } from "../../src/adaptadores/correo/doble.ts";
import {
  agruparEntradas,
  armarResumen,
  asuntoDelResumen,
  enviosQueQuedan,
  type ItemDeResumen,
} from "../../src/dominio/correo/resumen.ts";
import { REMITENTE, RESPONDER_A } from "../../src/puertos/envio-de-correo.ts";

const item = (cambios: Partial<ItemDeResumen>): ItemDeResumen => ({
  tipo: "factura",
  fecha: "2026-12-07",
  titulo: "Factura A-1",
  importe: "$ 100,00",
  vencida: false,
  enlace: "/servicios/1",
  ...cambios,
});

describe("resumen diario por mail", () => {
  it("sin nada no se manda", () => {
    expect(armarResumen([], "2026-12-07", "http://x")).toBeNull();
  });

  it("agrupa, deja lo vencido primero y no muestra grupos vacíos", () => {
    const grupos = agruparEntradas([
      item({ tipo: "recordatorio", titulo: "Llamar" }),
      item({ tipo: "egreso", titulo: "Pagar luz" }),
      item({ titulo: "Cobro tarde", fecha: "2026-12-09" }),
      item({ titulo: "Cobro viejo", fecha: "2026-12-01", vencida: true }),
    ]);
    expect(grupos.map((g) => g.titulo)).toEqual([
      "Cobros",
      "Pagos",
      "Recordatorios",
    ]);
    expect(grupos[0]?.items.map((i) => i.titulo)).toEqual([
      "Cobro viejo",
      "Cobro tarde",
    ]);
  });

  it("asunto con el número y enlaces a la app", () => {
    const resumen = armarResumen(
      [item({}), item({ tipo: "vencimiento", titulo: "ITV <camión>" })],
      "2026-12-07",
      "https://app.test/",
    );
    expect(resumen?.asunto).toBe("SeisM · 2 cosas para hoy");
    expect(asuntoDelResumen(1)).toBe("SeisM · 1 cosa para hoy");
    expect(resumen?.html).toContain("https://app.test/servicios/1");
    expect(resumen?.html).toContain("ITV &lt;camión&gt;");
    expect(resumen?.texto).toContain("vence hoy");
    expect(resumen?.texto).toContain(
      "Podés desactivarlo en tu cuenta de SeisM.",
    );
  });

  it("tope diario: con 90 envíos no quedan", () => {
    expect(enviosQueQuedan(0)).toBe(90);
    expect(enviosQueQuedan(89)).toBe(1);
    expect(enviosQueQuedan(90)).toBe(0);
    expect(enviosQueQuedan(120)).toBe(0);
  });

  it("el correo doble registra remitente y Reply-To fijos", async () => {
    const doble = crearCorreoDoble();
    const r = await doble.enviar({
      para: "a@ejemplo.test",
      asunto: "x",
      html: "<p>x</p>",
      texto: "x",
    });
    expect(r.ok).toBe(true);
    expect(doble.enviados[0]?.de).toBe("SeisM <info@seism.com.ar>");
    expect(doble.enviados[0]?.responderA).toBe("info@seism.com.ar");
    expect(REMITENTE).toContain("info@seism.com.ar");
    expect(RESPONDER_A).toBe("info@seism.com.ar");
  });
});
