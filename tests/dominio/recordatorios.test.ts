import { describe, expect, it } from "vitest";
import {
  archivoIcs,
  enlaceDeGoogleCalendar,
  ocurrenciasEnRango,
} from "../../src/dominio/calendario/recordatorios.ts";

const base = { repetirHasta: null };

describe("ocurrenciasEnRango", () => {
  it("sin repetición: su fecha, si cae en el rango (hasta exclusivo)", () => {
    const r = { fecha: "2026-12-10", repeticion: "no", ...base };
    expect(ocurrenciasEnRango(r, "2026-12-01", "2027-01-01")).toEqual([
      "2026-12-10",
    ]);
    expect(ocurrenciasEnRango(r, "2026-12-11", "2027-01-01")).toEqual([]);
    expect(ocurrenciasEnRango(r, "2026-12-01", "2026-12-10")).toEqual([]);
  });

  it("semanal: cada 7 días desde la fecha, también si el rango empieza mucho después", () => {
    const r = { fecha: "2026-11-02", repeticion: "semanal", ...base };
    expect(ocurrenciasEnRango(r, "2026-12-01", "2027-01-01")).toEqual([
      "2026-12-07",
      "2026-12-14",
      "2026-12-21",
      "2026-12-28",
    ]);
    expect(ocurrenciasEnRango(r, "2026-11-01", "2026-11-09")).toEqual([
      "2026-11-02",
    ]);
  });

  it("no ocurre antes de su primera fecha", () => {
    const r = { fecha: "2026-12-15", repeticion: "semanal", ...base };
    expect(ocurrenciasEnRango(r, "2026-12-01", "2026-12-20")).toEqual([
      "2026-12-15",
    ]);
  });

  it("mensual: el mismo día de cada mes; el 31 cae el último día del mes", () => {
    const r = { fecha: "2026-01-31", repeticion: "mensual", ...base };
    expect(ocurrenciasEnRango(r, "2026-01-01", "2026-06-01")).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
      "2026-04-30",
      "2026-05-31",
    ]);
    expect(ocurrenciasEnRango(r, "2028-02-01", "2028-03-01")).toEqual([
      "2028-02-29",
    ]);
  });

  it("mensual: salta al mes pedido sin recorrer todos los anteriores", () => {
    const r = { fecha: "2020-03-15", repeticion: "mensual", ...base };
    expect(ocurrenciasEnRango(r, "2026-12-01", "2027-01-01")).toEqual([
      "2026-12-15",
    ]);
  });

  it("repetirHasta es el último día que cuenta", () => {
    const r = {
      fecha: "2026-12-01",
      repeticion: "semanal",
      repetirHasta: "2026-12-15",
    };
    expect(ocurrenciasEnRango(r, "2026-12-01", "2027-01-01")).toEqual([
      "2026-12-01",
      "2026-12-08",
      "2026-12-15",
    ]);
  });
});

const reunion = {
  id: "11111111-1111-1111-1111-111111111111",
  titulo: "Reunión con MARA",
  fecha: "2026-12-03",
  hora: "10:30",
  duracionMinutos: 90,
  lugar: "https://meet.example.test/abc",
  descripcion: "Llevar el plan; y la propuesta",
  repeticion: "no",
  repetirHasta: null,
};

describe("enlaceDeGoogleCalendar", () => {
  it("con hora: fechas locales y zona de Argentina", () => {
    const url = new URL(enlaceDeGoogleCalendar(reunion));
    expect(url.origin + url.pathname).toBe(
      "https://calendar.google.com/calendar/render",
    );
    expect(url.searchParams.get("action")).toBe("TEMPLATE");
    expect(url.searchParams.get("text")).toBe("Reunión con MARA");
    expect(url.searchParams.get("dates")).toBe(
      "20261203T103000/20261203T120000",
    );
    expect(url.searchParams.get("ctz")).toBe("America/Argentina/Buenos_Aires");
    expect(url.searchParams.get("location")).toBe(reunion.lugar);
  });

  it("todo el día: del día al siguiente, sin zona", () => {
    const url = new URL(
      enlaceDeGoogleCalendar({ ...reunion, hora: null, duracionMinutos: null }),
    );
    expect(url.searchParams.get("dates")).toBe("20261203/20261204");
    expect(url.searchParams.get("ctz")).toBeNull();
  });

  it("una reunión que cruza la medianoche termina al otro día", () => {
    const url = new URL(
      enlaceDeGoogleCalendar({
        ...reunion,
        hora: "23:30",
        duracionMinutos: 60,
      }),
    );
    expect(url.searchParams.get("dates")).toBe(
      "20261203T233000/20261204T003000",
    );
  });

  it("una repetición semanal lleva su regla", () => {
    const url = new URL(
      enlaceDeGoogleCalendar({
        ...reunion,
        repeticion: "semanal",
        repetirHasta: "2026-12-31",
      }),
    );
    expect(url.searchParams.get("recur")).toBe(
      "RRULE:FREQ=WEEKLY;UNTIL=20270101T025959Z",
    );
  });
});

describe("archivoIcs", () => {
  const ahora = "20261130T120000Z";

  it("un VEVENT con hora, zona, lugar y texto escapado, con saltos CRLF", () => {
    const ics = archivoIcs(reunion, ahora);
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain(
      "DTSTART;TZID=America/Argentina/Buenos_Aires:20261203T103000",
    );
    expect(ics).toContain(
      "DTEND;TZID=America/Argentina/Buenos_Aires:20261203T120000",
    );
    expect(ics).toContain("SUMMARY:Reunión con MARA");
    expect(ics).toContain("DESCRIPTION:Llevar el plan\\; y la propuesta");
    expect(ics).toContain(`UID:${reunion.id}@seism-gestion`);
    expect(ics).not.toContain("RRULE");
  });

  it("todo el día usa fechas sin hora", () => {
    const ics = archivoIcs({ ...reunion, hora: null }, ahora);
    expect(ics).toContain("DTSTART;VALUE=DATE:20261203");
    expect(ics).toContain("DTEND;VALUE=DATE:20261204");
  });

  it("mensual el 31 cae el último día; semanal lleva su fin", () => {
    expect(
      archivoIcs(
        { ...reunion, fecha: "2026-01-31", repeticion: "mensual" },
        ahora,
      ),
    ).toContain("RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1");
    expect(
      archivoIcs(
        { ...reunion, repeticion: "semanal", repetirHasta: "2026-12-31" },
        ahora,
      ),
    ).toContain("RRULE:FREQ=WEEKLY;UNTIL=20270101T025959Z");
  });

  it("pliega las líneas largas a 75 bytes", () => {
    const largo = archivoIcs(
      { ...reunion, descripcion: "ñ".repeat(200) },
      ahora,
    );
    const codificador = new TextEncoder();
    for (const linea of largo.split("\r\n")) {
      expect(codificador.encode(linea).length).toBeLessThanOrEqual(75);
    }
  });
});
