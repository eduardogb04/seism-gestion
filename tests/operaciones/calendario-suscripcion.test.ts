import { beforeEach, describe, expect, it, vi } from "vitest";
import { feedIcs } from "../../src/dominio/calendario/recordatorios.ts";
import { hashDeToken } from "../../src/server/subidas-nucleo.ts";

type Fila = {
  id: string;
  usuarioId: string;
  tokenHash: string;
  revocadoEn: Date | null;
  usuario: { estado: string; eliminadoEn: Date | null; rol: string };
};

const bueno: Fila = {
  id: "s1",
  usuarioId: "u1",
  tokenHash: hashDeToken("secreto"),
  revocadoEn: null,
  usuario: { estado: "activo", eliminadoEn: null, rol: "operador" },
};
let fila: Fila | null = bueno;
const quienes: unknown[] = [];

vi.mock("../../src/infraestructura/arranque/armado.ts", () => ({
  armado: () => ({
    prisma: {
      calendarioSuscripcion: {
        findUnique: ({ where }: { where: { tokenHash: string } }) =>
          Promise.resolve(
            fila !== null && fila.tokenHash === where.tokenHash ? fila : null,
          ),
        update: () => Promise.resolve({}),
      },
    },
    calendario: {
      mes: (_p: unknown, quien: unknown) => {
        quienes.push(quien);
        return Promise.resolve({
          entradas: [
            {
              tipo: "factura",
              fecha: "2026-12-10",
              titulo: "Factura A-1 · Cliente SA",
              importe: "1234500",
              vencida: false,
              enlace: "/servicios/x",
              vencimiento: null,
              renovacion: null,
            },
          ],
        });
      },
    },
  }),
}));

const { GET } = await import(
  "../../src/app/calendario/suscripcion/[token]/route.ts"
);
const pedir = (token: string) =>
  GET(new Request("http://x/calendario/suscripcion/" + token), {
    params: Promise.resolve({ token }),
  });

beforeEach(() => {
  fila = { ...bueno, usuario: { ...bueno.usuario } };
  quienes.length = 0;
});

describe("feed de suscripción", () => {
  it("token equivocado: 404", async () => {
    expect((await pedir("otro")).status).toBe(404);
  });

  it("enlace revocado, usuario revocado o dado de baja: 404", async () => {
    for (const cambio of [
      { revocadoEn: new Date() },
      { usuario: { ...bueno.usuario, estado: "revocado" } },
      { usuario: { ...bueno.usuario, eliminadoEn: new Date() } },
    ]) {
      fila = { ...bueno, ...cambio };
      expect((await pedir("secreto")).status).toBe(404);
    }
  });

  it("token bueno: calendario con el rol actual y sin importes", async () => {
    const respuesta = await pedir("secreto");
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("content-type")).toBe(
      "text/calendar; charset=utf-8",
    );
    expect(respuesta.headers.get("cache-control")).toBe("private, max-age=900");
    expect(quienes[0]).toEqual({ id: "u1", rol: "operador" });
    const ics = await respuesta.text();
    expect(ics).toContain("Factura A-1");
    expect(ics).not.toContain("1234500");
    // 13 meses pedidos, la misma entrada en cada uno: una sola vez.
    expect(quienes).toHaveLength(13);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  });
});

describe("feedIcs", () => {
  it("dos entradas son dos VEVENT con UID distinto", () => {
    const ics = feedIcs(
      "SeisM",
      [
        {
          uid: "a",
          fecha: "2026-12-10",
          hora: null,
          titulo: "Uno",
          descripcion: null,
          url: "http://x/a",
        },
        {
          uid: "b",
          fecha: "2026-12-11",
          hora: "09:30",
          titulo: "Dos",
          descripcion: "Algo",
          url: "http://x/b",
        },
      ],
      "20261205T000000Z",
    );
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain("UID:a@seism-gestion");
    expect(ics).toContain("UID:b@seism-gestion");
    expect(ics).toContain("DTSTART;VALUE=DATE:20261210");
    expect(ics).toContain(
      "DTSTART;TZID=America/Argentina/Buenos_Aires:20261211T093000",
    );
  });
});
