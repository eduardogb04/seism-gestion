/**
 * Operaciones de Configuración (impuestos e IA) y la lectura de Impuestos.
 * Todo es solo para administradores: cada operación lo exige de nuevo con el
 * rol del llamador. Un dato inválido sale como rechazo del campo `_`.
 */

import { z } from "zod";
import {
  guardarAvisosActivos,
  guardarPreferenciaDeResumen,
  mandarMailDePrueba,
} from "../correo.ts";
import { guardarConfiguracionIa } from "../ia/panel.ts";
import {
  type ConfiguracionImpuestos,
  desplazarMes,
  guardarConfiguracion,
  leerConfiguracion,
  leerImpuestosDelMes,
} from "../impuestos.ts";
import { periodoDePantalla } from "../periodo.ts";
import {
  ESQUEMA_DE_MES,
  exigirAdministrador,
  jsonPlano,
  rechazoDeMensaje,
} from "./ayudas.ts";
import { definirOperacion, type Operacion } from "./operacion.ts";

/** `0,5230` o `0.5230` en enteros de `decimales` cifras; vacío es `null`; otra cosa, `undefined`. */
function aEntero(
  texto: string,
  decimales: number,
  maximo: number,
): number | null | undefined {
  const limpio = texto.trim().replace(",", ".");
  if (limpio === "") {
    return null;
  }
  if (!/^\d+(\.\d+)?$/.test(limpio)) {
    return undefined;
  }
  const valor = Math.round(Number(limpio) * 10 ** decimales);
  return valor > maximo ? undefined : valor;
}

/** `1234,56` o `1.234,56` en centavos. */
function aCentavos(texto: string): bigint | undefined {
  const limpio = texto.trim();
  if (limpio === "") {
    return 0n;
  }
  const normal = limpio.includes(",")
    ? limpio.replace(/\./g, "").replace(",", ".")
    : limpio;
  if (!/^\d{1,13}(\.\d{1,2})?$/.test(normal)) {
    return undefined;
  }
  const [enteros = "0", decimales = ""] = normal.split(".");
  return BigInt(enteros) * 100n + BigInt(decimales.padEnd(2, "0") || "0");
}

const TEXTO_NUMERICO = z.union([z.number(), z.string().max(30)]);

export const guardarImpuestos = definirOperacion({
  nombre: "configuracion.guardar_impuestos",
  descripcion:
    "Guarda la configuración de Impuestos: régimen (local o convenio multilateral), jurisdicción local, coeficiente (entre 0 y 1) y alícuota (en %) de cada jurisdicción, y el saldo a favor inicial de IVA con el mes desde el que rige (aaaa-mm). Reemplaza la configuración anterior. Solo para administradores.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      regimen: z.enum(["local", "convenio_multilateral"]),
      jurisdiccionLocal: z.string().max(40).optional(),
      jurisdicciones: z
        .array(
          z
            .object({
              jurisdiccion: z.string().max(40),
              coeficiente: TEXTO_NUMERICO.optional(),
              alicuota: TEXTO_NUMERICO.optional(),
            })
            .strict(),
        )
        .max(50),
      saldoInicialIva: TEXTO_NUMERICO.optional(),
      saldoDesde: z.string().max(7).optional(),
    })
    .strict(),
  async ejecutar(llamador, entrada) {
    exigirAdministrador(llamador);
    const jurisdicciones: ConfiguracionImpuestos["jurisdicciones"][number][] =
      [];
    for (const fila of entrada.jurisdicciones) {
      const { jurisdiccion } = fila;
      if (jurisdicciones.some((j) => j.jurisdiccion === jurisdiccion)) {
        throw rechazoDeMensaje(
          `La jurisdicción ${jurisdiccion} está repetida.`,
        );
      }
      const coeficiente = aEntero(String(fila.coeficiente ?? ""), 4, 10000);
      const alicuota = aEntero(String(fila.alicuota ?? ""), 2, 10000);
      if (coeficiente === undefined) {
        throw rechazoDeMensaje(
          `${jurisdiccion}: el coeficiente va entre 0 y 1 (por ejemplo 0,5230).`,
        );
      }
      if (alicuota === undefined) {
        throw rechazoDeMensaje(
          `${jurisdiccion}: la alícuota va en % entre 0 y 100 (por ejemplo 3,5).`,
        );
      }
      jurisdicciones.push({ jurisdiccion, coeficiente, alicuota });
    }
    const saldoInicialIva = aCentavos(String(entrada.saldoInicialIva ?? ""));
    if (saldoInicialIva === undefined) {
      throw rechazoDeMensaje(
        "El saldo a favor inicial no es un importe válido.",
      );
    }
    const saldoDesde = entrada.saldoDesde ?? "";
    if (saldoDesde !== "" && !ESQUEMA_DE_MES.safeParse(saldoDesde).success) {
      throw rechazoDeMensaje("El mes del saldo inicial no es válido.");
    }
    if (saldoInicialIva > 0n && saldoDesde === "") {
      throw rechazoDeMensaje("Indicá desde qué mes rige el saldo inicial.");
    }
    const jurisdiccionLocal = entrada.jurisdiccionLocal ?? "";
    await guardarConfiguracion(llamador.actor, {
      regimen: entrada.regimen,
      jurisdiccionLocal:
        jurisdiccionLocal === "" ? "catamarca" : jurisdiccionLocal,
      jurisdicciones,
      saldoInicialIva,
      saldoDesde: saldoDesde === "" ? null : saldoDesde,
    });
    return { ok: true as const };
  },
});

export const guardarIa = definirOperacion({
  nombre: "configuracion.guardar_ia",
  descripcion:
    "Guarda el modelo de IA de las lecturas, el del asistente, el tope de gasto y el CUIT de la configuración de IA del sistema. Solo para administradores. Es configuración de la IA del sistema: no se publica por MCP.",
  tipo: "escritura",
  usaIa: true,
  entrada: z
    .object({
      modelo: z.string().max(200),
      modeloAsistente: z.string().max(200),
      tope: z.string().max(50),
      cuit: z.string().max(50),
    })
    .strict(),
  async ejecutar(llamador, { modelo, modeloAsistente, tope, cuit }) {
    exigirAdministrador(llamador);
    const error = await guardarConfiguracionIa(
      llamador.actor.usuarioId,
      modelo,
      modeloAsistente,
      tope,
      cuit,
    );
    if (error !== null) {
      throw rechazoDeMensaje(error);
    }
    return { ok: true as const };
  },
});

export const verConfiguracionDeImpuestos = definirOperacion({
  nombre: "configuracion.ver_impuestos",
  descripcion:
    "Muestra la configuración de Impuestos: régimen, jurisdicciones con su coeficiente y alícuota, y el saldo inicial de IVA. Solo para administradores.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object({}).strict(),
  async ejecutar(llamador) {
    exigirAdministrador(llamador);
    return jsonPlano(await leerConfiguracion());
  },
});

export const verImpuestos = definirOperacion({
  nombre: "impuestos.ver",
  descripcion:
    "Muestra lo de Impuestos de un mes (aaaa-mm; por defecto el mes anterior): libros de IVA de ventas y compras, posición de IVA, Ingresos Brutos, retenciones sufridas y lo que falta revisar, en pesos. Solo para administradores.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object({ mes: ESQUEMA_DE_MES.optional() }).strict(),
  async ejecutar(llamador, { mes }) {
    exigirAdministrador(llamador);
    const periodo =
      mes ?? desplazarMes(periodoDePantalla({}, "este-mes").hoy, -1);
    return jsonPlano(await leerImpuestosDelMes(periodo));
  },
});

export const guardarAvisosPorMail = definirOperacion({
  nombre: "configuracion.guardar_avisos_por_mail",
  descripcion:
    "Prende o apaga el interruptor general de los avisos por mail (el resumen diario de las 8:00). Está apagado por defecto. Solo para administradores.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({ activo: z.boolean() }).strict(),
  async ejecutar(llamador, { activo }) {
    exigirAdministrador(llamador);
    await guardarAvisosActivos(llamador.actor.usuarioId, activo);
    return { ok: true as const };
  },
});

export const mandarMailDePruebaOp = definirOperacion({
  nombre: "configuracion.mandar_mail_de_prueba",
  descripcion:
    "Manda un mail de prueba al administrador que lo pide, para comprobar que los avisos por mail funcionan. Queda en el registro de envíos. Solo para administradores.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({}).strict(),
  async ejecutar(llamador) {
    exigirAdministrador(llamador);
    const salio = await mandarMailDePrueba(llamador.actor.usuarioId);
    if (!salio) {
      throw rechazoDeMensaje(
        "El mail de prueba no salió: mirá el estado en el registro de envíos.",
      );
    }
    return { ok: true as const };
  },
});

export const guardarResumenPorMail = definirOperacion({
  nombre: "configuracion.guardar_resumen_por_mail",
  descripcion:
    "Activa o desactiva, para la persona que llama, la casilla «Recibir el resumen diario por mail». Cada persona cambia solo la suya.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({ recibir: z.boolean() }).strict(),
  async ejecutar(llamador, { recibir }) {
    await guardarPreferenciaDeResumen(llamador.actor.usuarioId, recibir);
    return { ok: true as const };
  },
});

export const OPERACIONES_DE_CONFIGURACION: readonly Operacion[] = [
  guardarAvisosPorMail,
  mandarMailDePruebaOp,
  guardarResumenPorMail,
  guardarImpuestos,
  guardarIa,
  verConfiguracionDeImpuestos,
  verImpuestos,
];
