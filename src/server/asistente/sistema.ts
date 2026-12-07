/**
 * Lo que el asistente le puede pedir al sistema (A2): la implementación de
 * `ServiciosDelAsistente` sobre las mismas consultas y acciones que usan las
 * pantallas. Nada de SQL nuevo donde la pantalla ya lo resuelve, y toda
 * escritura va por el caso de uso de siempre, con la persona como actor (el
 * caso de uso vuelve a controlar su rol).
 *
 * Lo que sale de acá hacia el modelo son **datos**: textos que escribió otra
 * gente (títulos, clientes, hitos) llegan al modelo envueltos como dato por
 * el asistente; acá además se recortan.
 */
import { armado } from "../../infraestructura/arranque/armado.ts";
import type { ServiciosDelAsistente } from "../../puertos/asistente.ts";
import type { ValorJson } from "../../puertos/ia.ts";
import { buscar } from "../busqueda.ts";
import { OPERACIONES } from "../operaciones/registro.ts";
import { ejecutarEgreso, prepararEgresoDeAdjunto } from "./egreso.ts";
import { crearUsoDeOperaciones, type Resolutor } from "./operaciones.ts";

const recorte = (texto: string | null | undefined, largo = 160): string =>
  (texto ?? "").slice(0, largo);

/** Los ids que muestra la ficha de una propuesta, resueltos con lo que hay en la base. */
function resolutorDeBase(): Resolutor {
  const { prisma } = armado();
  const sinBaja = { eliminadoEn: null };
  return {
    async servicio(id) {
      const f = await prisma.servicio.findFirst({
        where: { id, ...sinBaja },
        select: { codigo: true, titulo: true },
      });
      return f === null ? null : `${f.codigo} · ${recorte(f.titulo, 80)}`;
    },
    async cliente(id) {
      const f = await prisma.cliente.findFirst({
        where: { id, ...sinBaja },
        select: { razonSocial: true },
      });
      return f === null ? null : recorte(f.razonSocial, 80);
    },
    async proveedor(id) {
      const f = await prisma.proveedor.findFirst({
        where: { id, ...sinBaja },
        select: { razonSocial: true },
      });
      return f === null ? null : recorte(f.razonSocial, 80);
    },
    async factura(id) {
      const f = await prisma.factura.findFirst({
        where: { id, ...sinBaja },
        select: { numero: true, servicio: { select: { codigo: true } } },
      });
      return f === null ? null : `${f.numero} (${f.servicio.codigo})`;
    },
    async hito(id) {
      const f = await prisma.servicioHito.findFirst({
        where: { id, ...sinBaja },
        select: { texto: true, servicio: { select: { codigo: true } } },
      });
      return f === null
        ? null
        : `${recorte(f.texto, 80)} (${f.servicio.codigo})`;
    },
  };
}

const MAXIMO_DE_DIAS_DE_AGENDA = 31;

function diasEntre(desde: string, hasta: string): number {
  return Math.round(
    (Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) /
      86_400_000,
  );
}

let uso: ReturnType<typeof crearUsoDeOperaciones> | undefined;
function usoDeOperaciones() {
  uso ??= crearUsoDeOperaciones({
    operaciones: OPERACIONES,
    resolutor: resolutorDeBase(),
  });
  return uso;
}

export function crearSistemaDelAsistente(): ServiciosDelAsistente {
  return {
    async buscar(_persona, texto) {
      const resultados = await buscar(texto);
      return resultados.map((r) => ({
        tipo: r.tipo,
        titulo: recorte(r.titulo),
        detalle: recorte(r.detalle),
      }));
    },

    async servicio(_persona, codigo) {
      const { prisma, servicios, cobros } = armado();
      const base = await prisma.servicio.findFirst({
        where: { codigo, eliminadoEn: null },
        select: {
          id: true,
          cliente: { select: { razonSocial: true } },
        },
      });
      if (base === null) {
        return { error: "No existe ese servicio." };
      }
      const [detalle, hitos, ordenes, avance] = await Promise.all([
        servicios.ver(base.id),
        prisma.servicioHito.findMany({
          where: { servicioId: base.id, eliminadoEn: null },
          orderBy: { orden: "asc" },
          select: { id: true, texto: true, realizadoEn: true },
        }),
        prisma.ordenCompra.findMany({
          where: {
            servicioId: base.id,
            eliminadoEn: null,
            reemplazadaEn: null,
          },
          select: { id: true, numero: true },
        }),
        cobros.avance(base.id),
      ]);
      return {
        codigo: detalle.codigo,
        titulo: recorte(detalle.titulo),
        cliente: recorte(base.cliente.razonSocial),
        etapa: detalle.estado,
        inicioReal: detalle.inicioReal,
        hitos: hitos.map((h) => ({
          id: h.id,
          texto: recorte(h.texto),
          cumplido: h.realizadoEn !== null,
        })),
        ordenesDeCompra: ordenes.map((o) => ({
          numero: recorte(o.numero, 40),
          montos: (avance.ordenes[o.id] ?? []).map((l) => ({
            moneda: l.moneda,
            total: l.total,
            facturado: l.facturado,
            cobrado: l.cobrado,
            pendienteDeCobro: l.pendiente,
          })),
        })),
        totales: avance.servicio.map((l) => ({
          moneda: l.moneda,
          ordenesDeCompraSinIva: l.total,
          facturadoConIva: l.facturado,
          cobrado: l.cobrado,
          pendienteDeCobro: l.pendiente,
        })),
        enlace: `/servicios/${base.id}`,
      };
    },

    async porCobrar() {
      const { filas, saldos } = await armado().cobros.porCobrar({});
      return {
        saldoPorMoneda: [...saldos],
        cantidad: filas.length,
        vencidas: filas.filter((f) => f.atraso !== "").length,
        primeras: filas.slice(0, 10).map((f) => ({
          factura: f.numero,
          servicio: f.servicio,
          cliente: recorte(f.cliente),
          vence: f.vencimiento,
          atraso: f.atraso,
          total: f.total,
          saldo: f.saldo,
        })),
      };
    },

    async porPagar() {
      const lista = await armado().pagos.porPagar({});
      const filas = lista.filas.filter((f) => f.conSaldo);
      return {
        saldoPorMoneda: [...lista.saldos],
        cantidad: lista.total,
        vencidos: filas.filter((f) => f.atraso !== "").length,
        primeros: filas.slice(0, 10).map((f) => ({
          concepto: recorte(f.concepto),
          proveedor: recorte(f.proveedor),
          vence: f.vencimiento,
          atraso: f.atraso,
          total: f.total,
          saldo: f.saldo,
        })),
      };
    },

    async agenda(persona, { desde, hasta }) {
      const dias = diasEntre(desde, hasta);
      if (dias < 0) {
        return { error: "«hasta» es anterior a «desde»." };
      }
      if (dias + 1 > MAXIMO_DE_DIAS_DE_AGENDA) {
        return { error: "Se pueden pedir hasta 31 días por vez." };
      }
      const meses = new Set([desde.slice(0, 7), hasta.slice(0, 7)]);
      const entradas: ValorJson[] = [];
      for (const mes of [...meses].sort()) {
        const calendario = await armado().calendario.mes(
          { mes },
          { id: persona.usuarioId, rol: persona.rol },
        );
        for (const e of calendario.entradas) {
          if (e.fecha >= desde && e.fecha <= hasta) {
            entradas.push({
              fecha: e.fecha,
              tipo: e.tipo,
              titulo: recorte(e.titulo),
              importe: e.importe,
              vencida: e.vencida,
            });
          }
        }
      }
      return {
        desde,
        hasta,
        cantidad: entradas.length,
        entradas: entradas.slice(0, 60),
      };
    },

    async facturado(_persona, mes) {
      const porMoneda: ValorJson[] = [];
      for (const moneda of ["ARS", "USD"]) {
        const l = await armado().tablero.listados.facturas({ mes, moneda });
        porMoneda.push({
          moneda,
          facturas: l.filas.length,
          totalSinIva: l.totalSinIva,
          iva: l.totalIva,
          totalConIva: l.total,
        });
      }
      return { mes, porMoneda };
    },

    buscarOperaciones: (_persona, texto) =>
      Promise.resolve(usoDeOperaciones().buscar(texto)),

    usarOperacion: (persona, nombre, entrada) =>
      usoDeOperaciones().usar(persona, nombre, entrada),

    prepararEgreso: (persona, argumentos) =>
      prepararEgresoDeAdjunto(persona, argumentos),

    async ejecutar(persona, accion, argumentos, propuestaId) {
      const hecho =
        accion === "usar_operacion"
          ? await usoDeOperaciones().ejecutar(persona, argumentos)
          : await ejecutarEgreso(persona, argumentos);
      if (hecho.ok) {
        // «<persona>, vía asistente»: queda en la auditoría junto a lo que cambió.
        await armado().prisma.auditoria.create({
          data: {
            entidad: "Asistente",
            entidadId: propuestaId,
            accion: "crear",
            despues: { accion, argumentos, via: "asistente" },
            actor: { tipo: "persona", usuarioId: persona.usuarioId },
            en: new Date(),
          },
        });
      }
      return hecho;
    },

    async nombreDeAdjunto(persona, id) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) {
        return null;
      }
      const adjunto = await armado().prisma.asistenteAdjunto.findFirst({
        where: { id, usuarioId: persona.usuarioId },
        select: { nombre: true },
      });
      return adjunto === null ? null : recorte(adjunto.nombre, 80);
    },
  };
}
