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
import {
  type LectorDeHitos,
  prepararRecordatorio,
  prepararTildarHito,
} from "../../casos-uso/asistente/preparar.ts";
import { diaDeLaSemana } from "../../dominio/asistente/fechas.ts";
import { identificadorDesde } from "../../dominio/compartido/identificador.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import type {
  AccionDeHacer,
  EjecucionDeAccion,
  Persona,
  ServiciosDelAsistente,
} from "../../puertos/asistente.ts";
import type { ValorJson } from "../../puertos/ia.ts";
import { buscar } from "../busqueda.ts";
import { ejecutarEgreso, prepararEgresoDeAdjunto } from "./egreso.ts";

const recorte = (texto: string | null | undefined, largo = 160): string =>
  (texto ?? "").slice(0, largo);

function actorDe(persona: Persona) {
  return {
    tipo: "persona" as const,
    usuarioId: identificadorDesde<"Usuario">(persona.usuarioId),
  };
}

/** Hoy en la Argentina, `aaaa-mm-dd`, según el reloj de la app. */
function hoy(): { fecha: string; dia: string } {
  const a = armado().ia.reloj.ahora();
  return {
    fecha: `${String(a.anio).padStart(4, "0")}-${String(a.mes).padStart(2, "0")}-${String(a.dia).padStart(2, "0")}`,
    dia: diaDeLaSemana(a.anio, a.mes, a.dia),
  };
}

function lectorDeHitos(): LectorDeHitos {
  const { prisma } = armado();
  return {
    async servicioPorCodigo(codigo) {
      const s = await prisma.servicio.findFirst({
        where: { codigo, eliminadoEn: null },
        select: {
          id: true,
          codigo: true,
          titulo: true,
          cliente: { select: { razonSocial: true, nombreCorto: true } },
        },
      });
      const etapa =
        s === null ? null : (await armado().servicios.ver(s.id)).etapa;
      return s === null || etapa === null
        ? null
        : {
            id: s.id,
            codigo: s.codigo,
            titulo: s.titulo,
            cliente: s.cliente.nombreCorto ?? s.cliente.razonSocial,
            etapa,
          };
    },
    async hitoPorId(id) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) {
        return null;
      }
      const h = await prisma.servicioHito.findFirst({
        where: { id, eliminadoEn: null },
        select: { id: true, servicioId: true, texto: true, realizadoEn: true },
      });
      return h === null
        ? null
        : {
            id: h.id,
            servicioId: h.servicioId,
            texto: h.texto,
            realizado: h.realizadoEn !== null,
          };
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

    prepararTildarHito: (persona, argumentos) =>
      prepararTildarHito(lectorDeHitos(), persona, argumentos),

    prepararRecordatorio: (persona, argumentos) => {
      const { fecha } = hoy();
      const [a, m, d] = argumentos.fecha.split("-").map(Number);
      return Promise.resolve(
        prepararRecordatorio(
          persona,
          argumentos,
          { fecha },
          diaDeLaSemana(a ?? 0, m ?? 1, d ?? 1),
        ),
      );
    },

    prepararEgreso: (persona, argumentos) =>
      prepararEgresoDeAdjunto(persona, argumentos),

    async ejecutar(persona, accion, argumentos, propuestaId) {
      const hecho = await ejecutarAccion(persona, accion, argumentos);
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

function objeto(valor: ValorJson): { readonly [clave: string]: ValorJson } {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor)
    ? (valor as { readonly [clave: string]: ValorJson })
    : {};
}

async function ejecutarAccion(
  persona: Persona,
  accion: AccionDeHacer,
  argumentos: ValorJson,
): Promise<EjecucionDeAccion> {
  const a = objeto(argumentos);
  const { prisma, planificacion, recordatorios, sucesos } = armado();
  const actor = actorDe(persona);

  if (accion === "tildar_hito") {
    const codigo = String(a.codigo ?? "");
    const cumplido = a.cumplido === true;
    // Se vuelve a validar contra la base justo antes de escribir.
    const control = await prepararTildarHito(lectorDeHitos(), persona, {
      servicio: codigo,
      hitoId: String(a.hitoId ?? ""),
      cumplido,
    });
    if (!control.ok) {
      return { ok: false, mensaje: control.motivo };
    }
    const hitoId = String(a.hitoId);
    const servicioId = String(a.servicioId);
    await planificacion.cambiarRealizadoDeHito(actor, hitoId, cumplido);
    const hito = await prisma.servicioHito.findUnique({
      where: { id: hitoId },
      select: { texto: true, servicio: { select: { clienteId: true } } },
    });
    if (!cumplido && hito !== null) {
      // Como en la pantalla: destildar deja una observación en el servicio.
      await sucesos.crear(
        actor,
        { clienteId: hito.servicio.clienteId, servicioId },
        {
          fecha: hoy().fecha,
          texto: `Hito "${hito.texto}" destildado desde el asistente.`,
          tipo: "observacion",
        },
      );
    }
    return {
      ok: true,
      mensaje: `El hito «${hito?.texto ?? ""}» quedó ${cumplido ? "tildado" : "sin tildar"}.`,
      enlace: `/servicios/${servicioId}`,
    };
  }

  if (accion === "crear_recordatorio") {
    const creado = await recordatorios.crear(actor, {
      titulo: String(a.titulo ?? ""),
      tipo: "recordatorio",
      fecha: String(a.fecha ?? ""),
      hora: typeof a.hora === "string" ? a.hora : "",
      duracionMinutos: "",
      lugar: "",
      descripcion: "",
      repeticion: "no",
      repetirHasta: "",
      avisoDias: "0",
      visibilidad: a.paraTodos === true ? "todos" : "yo",
      clienteId: "",
      servicioId: "",
    });
    if (!creado.ok) {
      return {
        ok: false,
        mensaje:
          Object.values(creado.errores)[0] ??
          "No se pudo crear el recordatorio.",
      };
    }
    return {
      ok: true,
      mensaje: "El recordatorio quedó en el calendario.",
      enlace: `/calendario/recordatorio/${creado.id}`,
    };
  }

  return ejecutarEgreso(persona, argumentos);
}
