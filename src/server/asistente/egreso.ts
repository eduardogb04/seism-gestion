/**
 * Registrar un egreso desde un archivo adjunto al chat (A2). Propone con la
 * lectura de comprobantes de A1 (`leerComprobanteDeEgreso`: QR de ARCA,
 * cruce de CUIT y suma de líneas) y, al confirmar, crea el egreso con el
 * mismo caso de uso del formulario, adjuntando el archivo original. Lo leído
 * se guarda en la propuesta: confirmar no vuelve a llamar al modelo.
 */

import { MARCADA } from "../../casos-uso/abm/definicion.ts";
import { EGRESOS } from "../../casos-uso/abm/egresos.ts";
import { PROVEEDORES } from "../../casos-uso/abm/proveedores.ts";
import {
  formatearCuit,
  normalizarCuit,
} from "../../dominio/compartido/cuit.ts";
import { identificadorDesde } from "../../dominio/compartido/identificador.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import type {
  ArgumentosDeEgreso,
  EjecucionDeAccion,
  Persona,
  PreparacionDeAccion,
} from "../../puertos/asistente.ts";
import type { ValorJson } from "../../puertos/ia.ts";
import { leerComprobanteDeEgreso } from "../ia/leer-comprobante.ts";

/** El centro de costo de los egresos de servicios, y el de los gastos generales. */
const CLASE_DE_SERVICIOS = "proyecto";
const CENTRO_DE_GASTOS_GENERALES = "Administración";

function conBarras(fecha: string): string {
  const [anio, mes, dia] = fecha.split("-");
  return `${dia}/${mes}/${anio}`;
}

async function centroDe(
  servicio: boolean,
): Promise<{ id: string; nombre: string } | null> {
  const { prisma } = armado();
  const centros = await prisma.centroCosto.findMany({
    where: { eliminadoEn: null, activo: true },
    select: { id: true, nombre: true, clase: true },
    orderBy: { nombre: "asc" },
  });
  if (servicio) {
    return centros.find((c) => c.clase === CLASE_DE_SERVICIOS) ?? null;
  }
  return (
    centros.find((c) => c.nombre === CENTRO_DE_GASTOS_GENERALES) ??
    centros.find((c) => c.clase === "gestion_administrativa") ??
    null
  );
}

export async function prepararEgresoDeAdjunto(
  persona: Persona,
  argumentos: ArgumentosDeEgreso,
): Promise<PreparacionDeAccion> {
  const { prisma } = armado();
  if (!EGRESOS.rolesQueEscriben.some((rol) => rol === persona.rol)) {
    return { ok: false, motivo: "No tenés permiso para registrar egresos." };
  }
  const adjunto = await prisma.asistenteAdjunto.findFirst({
    where: { id: argumentos.adjuntoId, usuarioId: persona.usuarioId },
  });
  if (adjunto === null) {
    return { ok: false, motivo: "No encuentro ese archivo adjunto." };
  }
  const servicio =
    argumentos.servicio === null
      ? null
      : await prisma.servicio.findFirst({
          where: { codigo: argumentos.servicio, eliminadoEn: null },
          select: { id: true, codigo: true, titulo: true },
        });
  if (argumentos.servicio !== null && servicio === null) {
    return { ok: false, motivo: "No existe ese servicio." };
  }
  const centro = await centroDe(servicio !== null);
  if (centro === null) {
    return {
      ok: false,
      motivo: "No hay un centro de costo activo para imputar este egreso.",
    };
  }
  const imagenes = Array.isArray(adjunto.imagenes)
    ? adjunto.imagenes.flatMap((valor) =>
        typeof valor === "string"
          ? [{ bytes: new Uint8Array(Buffer.from(valor, "base64")) }]
          : [],
      )
    : [];
  const lectura = await leerComprobanteDeEgreso({
    sesion: { usuarioId: persona.usuarioId, rol: persona.rol },
    imagenes,
    textoQr: adjunto.textoQr,
    egresoId: null,
  });
  if (!lectura.ok) {
    return { ok: false, motivo: lectura.mensaje };
  }
  const { campos } = lectura;
  if (
    campos.fecha === undefined ||
    campos.importe === undefined ||
    campos.importeMoneda === undefined
  ) {
    return {
      ok: false,
      motivo:
        "No pude leer la fecha o el total del comprobante: cargalo a mano desde Egresos.",
    };
  }
  const escrito: Record<string, string> = {
    ...campos,
    concepto: campos.concepto ?? "Comprobante cargado desde el asistente",
    centroCostoId: centro.id,
    servicioId: servicio?.id ?? "",
    observaciones: "Cargado con el asistente a partir de un archivo adjunto.",
  };
  // Un proveedor que no está cargado se propone dar de alta en la misma
  // confirmación, marcado «Para revisar» (pedido de Eduardo, 02/12). Si no se
  // leyó su CUIT, se le pide a la persona antes de proponer (25/12).
  const leido = lectura.proveedor;
  const porCrear =
    leido !== null &&
    leido.id === null &&
    leido.razonSocial !== null &&
    !argumentos.sinProveedor &&
    PROVEEDORES.rolesQueEscriben.some((rol) => rol === persona.rol);
  const cuitNuevo = porCrear
    ? normalizarCuit(argumentos.cuitProveedor ?? leido.cuit ?? "")
    : null;
  if (porCrear && cuitNuevo === null) {
    return {
      ok: false,
      motivo:
        argumentos.cuitProveedor === null
          ? `No pude leer el CUIT de «${leido.razonSocial}», que no está cargado como proveedor. Pedíselo a la persona para darlo de alta; si no lo tiene, registralo sin proveedor.`
          : `El CUIT «${argumentos.cuitProveedor}» no es válido (no coincide el dígito verificador). Pedile a la persona que lo revise.`,
    };
  }
  // Con el CUIT escrito a mano puede aparecer uno que ya estaba cargado.
  const yaCargado =
    cuitNuevo === null
      ? null
      : await prisma.proveedor.findFirst({
          where: { cuit: cuitNuevo, eliminadoEn: null },
          select: { razonSocial: true },
        });
  const proveedorNuevo =
    porCrear && cuitNuevo !== null
      ? {
          razonSocial: leido.razonSocial ?? "",
          cuit: cuitNuevo,
          condicionIva: leido.condicionIva ?? "",
        }
      : null;
  // El aviso de «no está cargado» sobra si la propuesta ya lo da de alta.
  const avisos = lectura.avisos
    .filter(
      (aviso) => proveedorNuevo === null || !aviso.includes("no está cargado"),
    )
    .slice(0, 3);
  return {
    ok: true,
    ficha: {
      titulo: `Registrar egreso «${escrito.concepto}»`,
      lineas: [
        `${campos.importeMoneda} ${campos.importe} · ${conBarras(campos.fecha)}`,
        servicio === null
          ? `Gasto general · ${centro.nombre}`
          : `${servicio.codigo} · ${servicio.titulo}`,
        yaCargado !== null
          ? `Proveedor: ${yaCargado.razonSocial}`
          : proveedorNuevo !== null
            ? `Proveedor nuevo: «${proveedorNuevo.razonSocial}» (CUIT ${formatearCuit(proveedorNuevo.cuit)}). Se da de alta marcado «Para revisar».`
            : lectura.proveedor === null
              ? "Proveedor sin leer"
              : `Proveedor: ${lectura.proveedor.razonSocial ?? lectura.proveedor.cuit ?? "sin leer"}${lectura.proveedor.id === null ? " (no está cargado: el egreso va sin proveedor)" : ""}`,
        ...avisos.map((aviso) => `Aviso: ${aviso}`),
        `Se adjunta el archivo original. Costo de la lectura: USD ${lectura.costoUsd}.`,
      ],
    },
    argumentos: {
      adjuntoId: adjunto.id,
      servicioCodigo: servicio?.codigo ?? null,
      escrito,
      proveedorNuevo,
    },
  };
}

function aObjeto(valor: ValorJson): { readonly [clave: string]: ValorJson } {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor)
    ? (valor as { readonly [clave: string]: ValorJson })
    : {};
}

/**
 * El proveedor de la propuesta: si mientras tanto alguien lo cargó (mismo
 * CUIT), se usa ese; si no, se da de alta con la marca «Para revisar».
 */
async function proveedorParaEgreso(
  persona: Persona,
  datos: { razonSocial: string; cuit: string; condicionIva: string },
): Promise<{ ok: true; id: string } | { ok: false; mensaje: string }> {
  const { prisma, abm } = armado();
  const cuit = normalizarCuit(datos.cuit);
  if (cuit === null) {
    return { ok: false, mensaje: "El CUIT del proveedor no es válido." };
  }
  const existente = await prisma.proveedor.findFirst({
    where: { cuit, eliminadoEn: null },
    select: { id: true },
  });
  if (existente !== null) {
    return { ok: true, id: existente.id };
  }
  if (!PROVEEDORES.rolesQueEscriben.some((rol) => rol === persona.rol)) {
    return {
      ok: false,
      mensaje: "No tenés permiso para dar de alta proveedores.",
    };
  }
  const creado = await abm.crear(
    {
      tipo: "persona",
      usuarioId: identificadorDesde<"Usuario">(persona.usuarioId),
    },
    PROVEEDORES,
    {
      razonSocial: datos.razonSocial,
      cuit,
      condicionIva: datos.condicionIva,
      paraRevisar: MARCADA,
      observaciones: "Lo dio de alta el asistente a partir de una factura.",
    },
  );
  if (!creado.ok) {
    return {
      ok: false,
      mensaje:
        Object.values(creado.errores)[0] ??
        "No se pudo dar de alta el proveedor.",
    };
  }
  return { ok: true, id: creado.registro.valor.id };
}

export async function ejecutarEgreso(
  persona: Persona,
  argumentos: ValorJson,
): Promise<EjecucionDeAccion> {
  const { prisma, abm } = armado();
  const a = aObjeto(argumentos);
  const escritoGuardado = aObjeto(a.escrito ?? null);
  const adjunto = await prisma.asistenteAdjunto.findFirst({
    where: { id: String(a.adjuntoId ?? ""), usuarioId: persona.usuarioId },
  });
  if (adjunto === null) {
    return { ok: false, mensaje: "El archivo adjunto ya no está." };
  }
  // Todo se vuelve a comprobar contra la base: el servicio y el centro tienen que seguir ahí.
  const servicio =
    typeof a.servicioCodigo === "string"
      ? await prisma.servicio.findFirst({
          where: { codigo: a.servicioCodigo, eliminadoEn: null },
          select: { id: true },
        })
      : null;
  if (typeof a.servicioCodigo === "string" && servicio === null) {
    return { ok: false, mensaje: "El servicio ya no existe." };
  }
  const centro = await centroDe(servicio !== null);
  if (centro === null) {
    return { ok: false, mensaje: "No hay un centro de costo activo." };
  }
  const escrito: Record<string, string> = {};
  for (const [clave, valor] of Object.entries(escritoGuardado)) {
    if (typeof valor === "string") {
      escrito[clave] = valor;
    }
  }
  escrito.centroCostoId = centro.id;
  escrito.servicioId = servicio?.id ?? "";
  const nuevo = aObjeto(a.proveedorNuevo ?? null);
  if (typeof nuevo.razonSocial === "string" && typeof nuevo.cuit === "string") {
    const proveedorId = await proveedorParaEgreso(persona, {
      razonSocial: nuevo.razonSocial,
      cuit: nuevo.cuit,
      condicionIva:
        typeof nuevo.condicionIva === "string" ? nuevo.condicionIva : "",
    });
    if (!proveedorId.ok) {
      return { ok: false, mensaje: proveedorId.mensaje };
    }
    escrito.proveedorId = proveedorId.id;
  }
  const creado = await abm.crear(
    {
      tipo: "persona",
      usuarioId: identificadorDesde<"Usuario">(persona.usuarioId),
    },
    EGRESOS,
    escrito,
    { nombre: adjunto.nombre, bytes: new Uint8Array(adjunto.archivo) },
  );
  if (!creado.ok) {
    return {
      ok: false,
      mensaje:
        Object.values(creado.errores)[0] ?? "No se pudo registrar el egreso.",
    };
  }
  return {
    ok: true,
    mensaje: "El egreso quedó registrado con su comprobante.",
    enlace: `/egresos/${creado.registro.valor.id}`,
  };
}
