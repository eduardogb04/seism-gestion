/**
 * Los avisos por mail (M1): el interruptor general, la preferencia de cada
 * persona, el resumen diario de las 8:00, el mail de prueba y el registro de
 * envíos (sin el cuerpo). Lo usan Configuración → Avisos por mail y el job del
 * worker. Nada de acá lanza por un mail que no salió: queda en el registro.
 */

import { randomUUID } from "node:crypto";
import { crearCorreoDoble } from "../adaptadores/correo/doble.ts";
import { crearCorreoResend } from "../adaptadores/correo/resend.ts";
import type { PrismaClient } from "../adaptadores/prisma/generado/client.ts";
import {
  armarResumen,
  enviosQueQuedan,
  TOPE_DIARIO_DE_SEGURIDAD,
} from "../dominio/correo/resumen.ts";
import { armado } from "../infraestructura/arranque/armado.ts";
import { exigirEntornoValido } from "../infraestructura/entorno.ts";
import { log } from "../infraestructura/log.ts";
import type { EnvioDeCorreo } from "../puertos/envio-de-correo.ts";

export const CLAVE_AVISOS_ACTIVOS = "correo.avisos_activos";

const ZONA = "America/Argentina/Buenos_Aires";
const DIAS_DE_REGISTRO = 90;

/** `aaaa-mm-dd` en hora de Argentina. */
export function hoyEnArgentina(ahora: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONA }).format(ahora);
}

/** El correo que elige `CORREO` (por defecto el doble, que no sale a la red). */
let doble: ReturnType<typeof crearCorreoDoble> | null = null;
export function correoDelEntorno(): EnvioDeCorreo {
  const entorno = exigirEntornoValido("el correo");
  if (entorno.CORREO === "resend" && entorno.RESEND_API_KEY !== undefined) {
    return crearCorreoResend(entorno.RESEND_API_KEY);
  }
  doble ??= crearCorreoDoble(log);
  return doble;
}

export async function avisosActivos(prisma: PrismaClient): Promise<boolean> {
  const fila = await prisma.configuracion.findUnique({
    where: { clave: CLAVE_AVISOS_ACTIVOS },
  });
  return fila?.valor === "true";
}

export async function guardarAvisosActivos(
  usuarioId: string,
  activo: boolean,
): Promise<void> {
  const valor = String(activo);
  await armado().prisma.configuracion.upsert({
    where: { clave: CLAVE_AVISOS_ACTIVOS },
    create: { clave: CLAVE_AVISOS_ACTIVOS, valor, actualizadoPor: usuarioId },
    update: { valor, actualizadoPor: usuarioId },
  });
}

export async function preferenciaDeResumen(
  usuarioId: string,
): Promise<boolean> {
  const fila = await armado().prisma.usuario.findUnique({
    where: { id: usuarioId },
    select: { resumenPorMail: true },
  });
  return fila?.resumenPorMail ?? true;
}

export async function guardarPreferenciaDeResumen(
  usuarioId: string,
  recibir: boolean,
): Promise<void> {
  await armado().prisma.usuario.update({
    where: { id: usuarioId },
    data: { resumenPorMail: recibir },
  });
}

export type EnvioRegistrado = {
  readonly id: string;
  readonly en: Date;
  readonly destinatario: string;
  readonly asunto: string;
  readonly estado: string;
};

export async function ultimosEnvios(
  cuantos = 30,
): Promise<readonly EnvioRegistrado[]> {
  const filas = await armado().prisma.correoEnviado.findMany({
    orderBy: { en: "desc" },
    take: cuantos,
  });
  return filas.map(({ id, en, destinatario, asunto, estado }) => ({
    id,
    en,
    destinatario,
    asunto,
    estado,
  }));
}

async function mandarYRegistrar(
  prisma: PrismaClient,
  correo: EnvioDeCorreo,
  datos: {
    readonly usuarioId: string;
    readonly para: string;
    readonly asunto: string;
    readonly html: string;
    readonly texto: string;
    readonly tipo: "resumen_diario" | "prueba";
  },
  ahora: Date,
): Promise<boolean> {
  const resultado = await correo.enviar({
    para: datos.para,
    asunto: datos.asunto,
    html: datos.html,
    texto: datos.texto,
  });
  await prisma.correoEnviado.create({
    data: {
      id: randomUUID(),
      en: ahora,
      usuarioId: datos.usuarioId,
      destinatario: datos.para,
      asunto: datos.asunto,
      tipo: datos.tipo,
      estado: resultado.ok ? "enviado" : "error",
      idProveedor: resultado.ok ? resultado.idProveedor : null,
      error: resultado.ok ? null : resultado.error.slice(0, 200),
    },
  });
  return resultado.ok;
}

/** Le manda un mail de prueba al administrador que lo pide; dice si salió. */
export async function mandarMailDePrueba(usuarioId: string): Promise<boolean> {
  const { prisma } = armado();
  const persona = await prisma.usuario.findUnique({
    where: { id: usuarioId },
    select: { email: true },
  });
  if (persona === null) {
    return false;
  }
  const asunto = "SeisM · mail de prueba";
  return mandarYRegistrar(
    prisma,
    correoDelEntorno(),
    {
      usuarioId,
      para: persona.email,
      asunto,
      html: "<p>Si ves este mail, los avisos por mail de SeisM funcionan.</p>",
      texto: "Si ves este mail, los avisos por mail de SeisM funcionan.",
      tipo: "prueba",
    },
    new Date(),
  );
}

/** Deja un recordatorio de hoy en la campana de cada administrador activo (una vez por día). */
async function avisarTopeAAdministradores(
  prisma: PrismaClient,
  hoy: string,
  ahora: Date,
): Promise<void> {
  const titulo = "Se alcanzó el tope diario de mails: se frenó el resumen";
  const admins = await prisma.usuario.findMany({
    where: { rol: "administrador", estado: "activo", eliminadoEn: null },
    select: { id: true },
  });
  const actor = { tipo: "sistema", proceso: "correo-resumen" };
  for (const { id } of admins) {
    const ya = await prisma.recordatorio.findFirst({
      where: {
        titulo,
        fecha: new Date(`${hoy}T00:00:00Z`),
        responsableId: id,
        eliminadoEn: null,
      },
    });
    if (ya === null) {
      await prisma.recordatorio.create({
        data: {
          id: randomUUID(),
          titulo,
          tipo: "otro",
          fecha: new Date(`${hoy}T00:00:00Z`),
          descripcion: `El plan gratis admite 100 mails por día; el resumen se frena al llegar a ${TOPE_DIARIO_DE_SEGURIDAD}. Los que faltaron salen mañana si siguen pendientes.`,
          responsableId: id,
          compartido: false,
          avisoDias: 0,
          repeticion: "no",
          creadoEn: ahora,
          creadoPor: actor,
          actualizadoEn: ahora,
          actualizadoPor: actor,
        },
      });
    }
  }
}

export type ResultadoDelResumen = {
  readonly activo: boolean;
  readonly enviados: number;
  readonly sinNada: number;
  readonly errores: number;
  readonly frenadoPorTope: boolean;
};

/** El resumen diario: a cada persona activa que lo quiere y tiene algo en su campana. */
export async function enviarResumenesDiarios(
  ahora: Date = new Date(),
  correo: EnvioDeCorreo = correoDelEntorno(),
): Promise<ResultadoDelResumen> {
  const { prisma, calendario } = armado();
  const resultado = {
    activo: false,
    enviados: 0,
    sinNada: 0,
    errores: 0,
    frenadoPorTope: false,
  };
  if (!(await avisosActivos(prisma))) {
    return resultado;
  }
  const hoy = hoyEnArgentina(ahora);
  const urlPublica = exigirEntornoValido("el correo").APP_URL_PUBLICA;
  if (urlPublica === undefined) {
    log.warn("resumen por mail: falta APP_URL_PUBLICA, no se manda");
    return { ...resultado, activo: true };
  }
  await prisma.correoEnviado.deleteMany({
    where: {
      en: { lt: new Date(ahora.getTime() - DIAS_DE_REGISTRO * 86_400_000) },
    },
  });
  const yaEnviadosHoy = await prisma.correoEnviado.count({
    where: { estado: "enviado", en: { gte: new Date(`${hoy}T03:00:00Z`) } },
  });
  let quedan = enviosQueQuedan(yaEnviadosHoy);
  const personas = await prisma.usuario.findMany({
    where: { estado: "activo", eliminadoEn: null, resumenPorMail: true },
    orderBy: { email: "asc" },
  });
  let enviados = 0;
  let sinNada = 0;
  let errores = 0;
  let frenado = false;
  for (const persona of personas) {
    const avisos = await calendario.avisos({
      id: persona.id,
      rol: persona.rol,
    });
    const mail = armarResumen(
      avisos.entradas.map(
        ({ tipo, fecha, titulo, importe, vencida, enlace }) => ({
          tipo,
          fecha,
          titulo,
          importe,
          vencida,
          enlace,
        }),
      ),
      hoy,
      urlPublica,
    );
    if (mail === null) {
      sinNada += 1;
      continue;
    }
    if (quedan <= 0) {
      frenado = true;
      break;
    }
    quedan -= 1;
    const salio = await mandarYRegistrar(
      prisma,
      correo,
      {
        usuarioId: persona.id,
        para: persona.email,
        asunto: mail.asunto,
        html: mail.html,
        texto: mail.texto,
        tipo: "resumen_diario",
      },
      ahora,
    );
    if (salio) {
      enviados += 1;
    } else {
      errores += 1;
    }
  }
  if (frenado) {
    await avisarTopeAAdministradores(prisma, hoy, ahora);
  }
  return { activo: true, enviados, sinNada, errores, frenadoPorTope: frenado };
}
