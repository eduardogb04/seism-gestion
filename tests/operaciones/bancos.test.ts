import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import type { Prisma } from "../../src/adaptadores/prisma/generado/client.ts";
import { crearXlsx } from "../../src/server/formatos/xlsx.ts";
import { crearZip } from "../../src/server/formatos/zip.ts";
import { ejecutarOperacion } from "../../src/server/operaciones/ejecutar.ts";
import type { Llamador } from "../../src/server/operaciones/operacion.ts";
import { operacionPorNombre } from "../../src/server/operaciones/registro.ts";

const armadoFalso = vi.hoisted(() => vi.fn());
vi.mock("../../src/infraestructura/arranque/armado.ts", () => ({
  armado: armadoFalso,
}));

const cuentaId = "11111111-1111-4111-8111-111111111111";
const cajaId = "22222222-2222-4222-8222-222222222222";
const centroId = "33333333-3333-4333-8333-333333333333";
const usuario = {
  tipo: "persona" as const,
  usuarioId: "44444444-4444-4444-8444-444444444444",
};
const admin = { actor: usuario, rol: "administrador" } as Llamador;
const operador = { actor: usuario, rol: "operador" } as Llamador;
const dia = (s: string) => new Date(`${s}T00:00:00Z`);

type Linea = Prisma.ExtractoLineaCreateManyInput & { id: string };
type Vinculo = { lineaId?: string; registro?: string };
type Grupo = {
  id: string;
  cuentaId: string;
  creadoEn: Date;
  eliminadoEn: Date | null;
  vinculos: Vinculo[];
};
type Pago = {
  id: string;
  cuentaId: string;
  egresoId: string;
  fecha: Date;
  salidaCentavos: bigint;
  salidaMoneda: string;
  egreso: { concepto: string; centroCosto: { nombre: string } };
};

function memoriaBancaria() {
  const cuentas = [
    {
      id: cuentaId,
      nombre: "Banco Ficticio",
      tipo: "banco",
      moneda: "ARS",
      activa: true,
      eliminadoEn: null,
      saldoInicialFecha: null,
      saldoInicialCentavos: null,
      mapeoExtracto: null,
    },
    {
      id: cajaId,
      nombre: "Caja Ficticia",
      tipo: "efectivo",
      moneda: "ARS",
      activa: true,
      eliminadoEn: null,
      saldoInicialFecha: dia("2026-11-30"),
      saldoInicialCentavos: 0n,
      mapeoExtracto: null,
    },
  ];
  const pagoInicial: Pago = {
    id: randomUUID(),
    cuentaId,
    egresoId: randomUUID(),
    fecha: dia("2026-12-02"),
    salidaCentavos: 2500n,
    salidaMoneda: "ARS",
    egreso: {
      concepto: "Pago de prueba",
      centroCosto: { nombre: "Proyecto ficticio" },
    },
  };
  const pagos = [pagoInicial];
  const cobros = [
    ["2026-12-01", 10_000n],
    ["2026-12-07", 1_200n],
    ["2026-12-07", 1_800n],
  ].map(([f, entradaCentavos]) => ({
    id: randomUUID(),
    cuentaId,
    fecha: dia(String(f)),
    entradaCentavos,
    importeCentavos: 12_000n,
    entradaMoneda: "ARS",
    facturaId: randomUUID(),
    factura: {
      numero: "0000-000001",
      servicio: { cliente: { razonSocial: "Cliente ficticio" } },
    },
  }));
  const movimientos: (Prisma.MovimientoCuentaUncheckedCreateInput & {
    id: string;
  })[] = [];
  const lineas: Linea[] = [];
  const grupos: Grupo[] = [];
  const lotes: { id: string; cuentaId: string; completo: boolean }[] = [];
  const gastos = new Map<
    string,
    { importe: { centavos: bigint; moneda: string }; concepto: string }
  >();
  const candidatos = (id: string) =>
    !grupos.some(
      (g) => g.eliminadoEn === null && g.vinculos.some((v) => v.lineaId === id),
    );
  const buscarLineas = (where: {
    id?: string | { in: string[] };
    cuentaId: string;
    estado?: string;
    vinculos?: unknown;
  }) =>
    lineas.filter(
      (l) =>
        l.cuentaId === where.cuentaId &&
        (where.id === undefined ||
          (typeof where.id === "string"
            ? l.id === where.id
            : where.id.in.includes(l.id))) &&
        (where.estado === undefined || l.estado === where.estado) &&
        (!where.vinculos || candidatos(l.id)),
    );
  const enCuenta = (
    r: { cuentaId: string; id: string; fecha: Date },
    where: {
      cuentaId: { in: string[] };
      id?: { in: string[] };
      fecha: { lt?: Date };
    },
  ) =>
    where.cuentaId.in.includes(r.cuentaId) &&
    (!where.id || where.id.in.includes(r.id)) &&
    (!where.fecha.lt || r.fecha < where.fecha.lt);
  const db = {
    $queryRaw: vi.fn(async () => []),
    $transaction: async <T>(trabajo: (tx: unknown) => Promise<T>) =>
      trabajo(db),
    auditoria: { create: vi.fn(async () => ({})) },
    cuenta: {
      findFirst: vi.fn(
        async ({ where }) => cuentas.find((c) => c.id === where.id) ?? null,
      ),
      findMany: vi.fn(async ({ where }) =>
        cuentas.filter((c) => !where.id || where.id.in.includes(c.id)),
      ),
      update: vi.fn(async ({ where, data }) =>
        Object.assign(cuentas.find((c) => c.id === where.id) ?? {}, data),
      ),
    },
    centroCosto: { findFirst: vi.fn(async () => ({ id: centroId })) },
    proveedor: { findFirst: vi.fn(async () => null) },
    pago: {
      findMany: vi.fn(async ({ where }) =>
        pagos
          .filter((p) => enCuenta(p, where))
          .map((p) => ({ ...p, cheques: [] })),
      ),
      findFirstOrThrow: vi.fn(async ({ where }) =>
        pagos.find((p) => p.egresoId === where.egresoId),
      ),
    },
    cobro: {
      findMany: vi.fn(async ({ where }) =>
        cobros.filter((c) => enCuenta(c, where)),
      ),
    },
    movimientoCuenta: {
      findMany: vi.fn(async ({ where }) =>
        movimientos.filter((m) => !where.id || where.id.in.includes(m.id)),
      ),
      create: vi.fn(async ({ data }) => {
        const nuevo = { id: randomUUID(), ...data };
        movimientos.push(nuevo);
        return nuevo;
      }),
    },
    extractoLinea: {
      findFirst: vi.fn(async ({ where }) => buscarLineas(where)[0] ?? null),
      findMany: vi.fn(async ({ where }) =>
        buscarLineas(where).sort(
          (a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime(),
        ),
      ),
      createMany: vi.fn(
        async ({
          data,
        }: {
          data: readonly Prisma.ExtractoLineaCreateManyInput[];
        }) => {
          lineas.push(...data.map((l) => ({ ...l, id: randomUUID() })));
        },
      ),
      update: vi.fn(async ({ where, data }) =>
        Object.assign(lineas.find((l) => l.id === where.id) ?? {}, data),
      ),
    },
    loteExtracto: {
      create: vi.fn(async ({ data }) => {
        const lote = { id: randomUUID(), ...data };
        lotes.push(lote);
        return lote;
      }),
      findFirst: vi.fn(
        async ({ where }) =>
          lotes.filter((l) => l.cuentaId === where.cuentaId).at(-1) ?? null,
      ),
    },
    conciliacion: {
      create: vi.fn(async ({ data }) => {
        const grupo = {
          ...data,
          id: randomUUID(),
          eliminadoEn: null,
          vinculos: data.vinculos.create,
        };
        grupos.push(grupo);
        return grupo;
      }),
      findMany: vi.fn(async ({ where }) =>
        grupos.filter((g) => g.cuentaId === where.cuentaId && !g.eliminadoEn),
      ),
      updateMany: vi.fn(async ({ where, data }) => {
        const grupo = grupos.find(
          (g) =>
            g.id === where.id &&
            g.cuentaId === where.cuentaId &&
            !g.eliminadoEn,
        );
        if (grupo === undefined) return { count: 0 };
        Object.assign(grupo, data);
        return { count: 1 };
      }),
    },
    conciliacionVinculo: {
      findMany: vi.fn(async ({ where }) =>
        grupos
          .filter(
            (g) => g.cuentaId === where.conciliacion.cuentaId && !g.eliminadoEn,
          )
          .flatMap((g) => g.vinculos.filter((v) => v.registro !== undefined)),
      ),
    },
  };
  const crear = vi.fn(async (_actor, _definicion, escrito) => {
    const valor = {
      id: randomUUID(),
      importe: {
        centavos: BigInt(escrito.importe.replace(",", "")),
        moneda: escrito.importeMoneda,
      },
      concepto: escrito.concepto,
    };
    gastos.set(valor.id, valor);
    return { ok: true, registro: { valor } };
  });
  const registrarPago = vi.fn(async (_actor, egresoId: string, escrito) => {
    const gasto = gastos.get(egresoId);
    if (gasto === undefined) throw new Error("Falta el egreso");
    pagos.push({
      id: randomUUID(),
      egresoId,
      cuentaId: escrito.cuentaId,
      fecha: dia(escrito.fecha),
      salidaCentavos: gasto.importe.centavos,
      salidaMoneda: gasto.importe.moneda,
      egreso: {
        concepto: gasto.concepto,
        centroCosto: { nombre: "Administración" },
      },
    });
    return { ok: true };
  });
  armadoFalso.mockReturnValue({
    prisma: db,
    abmYPagosEn: () => ({ abm: { crear }, pagos: { registrarPago } }),
  });
  return { lineas, grupos, pagos, cobros, crear, registrarPago, db };
}

async function llamar(
  nombre: string,
  entrada: unknown,
  archivo: { nombre: string; bytes: Uint8Array } | null = null,
  llamador = operador,
) {
  const op = operacionPorNombre(`bancos.${nombre}`);
  if (op === undefined) throw new Error(nombre);
  return ejecutarOperacion(op, llamador, entrada, archivo);
}

const CSV = `Fecha;Concepto;Importe;Saldo;Referencia
2026-12-01;Cobro de prueba;100,00;1.100,00;COB-FIC
2026-12-02;Pago de prueba;-25,00;1.075,00;PAG-FIC
2026-12-03;Comisión de prueba;-3,00;1.072,00;COM-FIC
2026-12-04;IMP.LEY 25413;-2,00;1.070,00;IMP-FIC
2026-12-05;Transferencia a caja;-20,00;1.050,00;TRF-FIC
2026-12-06;Aporte ficticio;10,00;1.060,00;APO-FIC
2026-12-06;Aporte ficticio;10,00;1.060,00;APO-FIC
2026-12-07;Depósito de dos cobros;30,00;1.090,00;DEP-FIC`;
const mapeo = {
  saltar: 0,
  decimal: ",",
  fecha: 0,
  descripcion: 1,
  importe: 2,
  debito: null,
  credito: null,
  saldo: 3,
  referencia: 4,
};

it("recorre por el registro saldo, importación, conciliación, gastos y cash flow", async () => {
  const memoria = memoriaBancaria();
  const archivo = {
    nombre: "tmp-extracto.csv",
    bytes: new TextEncoder().encode(CSV),
  };
  const inicial = { cuentaId, fecha: "2026-11-30", importe: "1.000,00" };
  expect(await llamar("fijar_saldo_inicial", inicial)).toMatchObject({
    ok: false,
    codigo: "AUT-0003",
  });
  expect(
    await llamar("fijar_saldo_inicial", inicial, null, admin),
  ).toMatchObject({ ok: true });
  expect(
    await llamar("previsualizar_extracto", { cuentaId }, archivo),
  ).toMatchObject({ ok: true, valor: { mapeo } });
  expect(
    await llamar(
      "importar_extracto",
      { cuentaId, completo: true, mapeo },
      archivo,
    ),
  ).toEqual({
    ok: true,
    valor: { nuevas: 7, posibles: 1, saltadas: 0 },
  });

  const fila = (n: number) => memoria.lineas.find((l) => l.fila === n)?.id;
  const [primerCobro, otroCobro, ultimoCobro] = memoria.cobros;
  const propuestas = [
    { lineaId: fila(2), registroId: `cobro:${primerCobro?.id}` },
    { lineaId: fila(3), registroId: `pago:${memoria.pagos[0]?.id}` },
  ];
  expect(await llamar("ver_conciliacion", { cuentaId })).toMatchObject({
    ok: true,
    valor: { propuestas: expect.arrayContaining(propuestas) },
  });
  expect(
    await llamar("conciliar_propuestas", { cuentaId, propuestas }),
  ).toEqual({ ok: true, valor: { conciliadas: 2 } });
  expect(
    await llamar("conciliar_propuestas", { cuentaId, propuestas }),
  ).toMatchObject({ ok: false, codigo: "ENTRADA" });

  for (const [n, importe] of [
    [4, "3,00"],
    [5, "2,00"],
  ] as const) {
    const estado = await llamar("preparar_gasto", {
      cuentaId,
      lineaId: fila(n),
    });
    expect(estado).toMatchObject({
      ok: true,
      valor: { escrito: { centroCostoId: centroId, importe } },
    });
    if (!estado.ok) throw new Error("Faltó el alta precargada");
    const { escrito } = estado.valor as { escrito: Record<string, string> };
    expect(
      await llamar("crear_gasto", { cuentaId, lineaId: fila(n), ...escrito }),
    ).toMatchObject({ ok: true });
  }
  expect(memoria.crear).toHaveBeenLastCalledWith(
    expect.anything(),
    expect.anything(),
    expect.objectContaining({
      observaciones: expect.stringContaining(
        "el contador puede computar una parte a cuenta de Ganancias",
      ),
    }),
    null,
  );
  expect(memoria.registrarPago).toHaveBeenCalledTimes(2);
  expect(
    await llamar("registrar_movimiento", {
      cuentaId,
      clase: "transferencia",
      otraCuentaId: cajaId,
      lineaId: fila(6),
      sentido: "salida",
      fecha: "2026-12-05",
      fechaOtra: "2026-12-06",
      importe: "20,00",
    }),
  ).toMatchObject({ ok: true });
  expect(
    await llamar("resolver_linea", {
      cuentaId,
      id: fila(8),
      decision: "descartar",
    }),
  ).toMatchObject({ ok: true });
  const deposito = {
    cuentaId,
    lineas: [fila(9)],
    registros: [`cobro:${otroCobro?.id}`, `cobro:${ultimoCobro?.id}`],
  };
  expect(
    await llamar("conciliar_grupo", {
      ...deposito,
      registros: deposito.registros.slice(0, 1),
    }),
  ).toMatchObject({ ok: false, codigo: "ENTRADA" });
  const grupo = await llamar("conciliar_grupo", deposito);
  expect(grupo).toMatchObject({ ok: true });
  expect(await llamar("ver_conciliacion", { cuentaId })).toMatchObject({
    ok: true,
    valor: {
      ausentes: [],
      control: {
        banco: "109000",
        libro: "108000",
        pendientes: "1000",
        ausentes: "0",
      },
    },
  });
  expect(await llamar("ver_libro", { cuentaId, mes: "2026-12" })).toMatchObject(
    {
      ok: true,
      valor: {
        apertura: "100000",
        cierre: "108000",
        filas: expect.arrayContaining([
          expect.objectContaining({
            centavos: "-2000",
            clase: "transferencia",
          }),
        ]),
      },
    },
  );
  const flujo = await llamar("ver_cash_flow", { mes: "2026-12" });
  expect(flujo).toMatchObject({
    ok: true,
    valor: expect.arrayContaining([
      expect.objectContaining({
        moneda: "ARS",
        total: {
          inicial: "100000",
          final: "110000",
          entradas: "13000",
          salidas: "3000",
        },
        movimientos: [
          { categoria: "Transferencia", entradas: "2000", salidas: "2000" },
        ],
      }),
    ]),
  });
  expect(
    await llamar("desconciliar_grupo", {
      cuentaId,
      id: memoria.grupos.at(-1)?.id,
    }),
  ).toMatchObject({ ok: true });
  expect(await llamar("conciliar_grupo", deposito)).toMatchObject({ ok: true });
  expect(
    await llamar(
      "importar_extracto",
      { cuentaId, completo: false, mapeo },
      archivo,
    ),
  ).toMatchObject({ ok: true, valor: { nuevas: 0, posibles: 8 } });
  expect(await llamar("ver_conciliacion", { cuentaId })).toMatchObject({
    ok: true,
    valor: { control: null, ausentes: [] },
  });
});

it("lee XLSX con inlineStr, sharedStrings y números de la primera hoja del libro", async () => {
  memoriaBancaria();
  const bytes = crearXlsx([
    {
      nombre: "Banco",
      columnas: ["Fecha", "Concepto", "Importe"],
      filas: [[46023, "Comisión", { centavos: -300n }]],
    },
  ]);
  expect(
    await llamar(
      "previsualizar_extracto",
      { cuentaId },
      { nombre: "ejemplo.xlsx", bytes },
    ),
  ).toMatchObject({
    ok: true,
    valor: { filas: [["46023", "Comisión", "-3.00"]] },
  });
  const partes = {
    "xl/workbook.xml":
      '<workbook><sheets><sheet r:id="elegida"/><sheet r:id="otra"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels":
      '<Relationships><Relationship Id="elegida" Target="worksheets/sheet2.xml"/></Relationships>',
    "xl/worksheets/sheet2.xml":
      '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row><row r="2"><c r="A2"><v>46023</v></c><c r="B2" t="s"><v>3</v></c><c r="C2"><v>-2.05</v></c></row></sheetData></worksheet>',
    "xl/sharedStrings.xml":
      "<sst><si><t>Fecha</t></si><si><t>Descripción</t></si><si><t>Importe</t></si><si><r><t>Comisi&#243;n </t></r><r><t>&amp; IVA</t></r></si></sst>",
  };
  const zip = crearZip(
    Object.entries(partes).map(([ruta, xml]) => ({
      ruta,
      bytes: new TextEncoder().encode(xml),
    })),
  );
  expect(
    await llamar(
      "previsualizar_extracto",
      { cuentaId, mapeo: { ...mapeo, saldo: null, referencia: null } },
      { nombre: "ejemplo.xlsx", bytes: zip },
    ),
  ).toMatchObject({
    ok: true,
    valor: { filas: [["46023", "Comisión & IVA", "-2,05"]] },
  });
  expect(
    await llamar(
      "previsualizar_extracto",
      { cuentaId },
      { nombre: "viejo.xls", bytes },
    ),
  ).toMatchObject({
    ok: false,
    errores: { _: expect.stringContaining(".xls antiguo") },
  });
});
