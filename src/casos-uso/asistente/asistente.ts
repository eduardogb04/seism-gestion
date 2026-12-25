/**
 * El asistente (A2, `Specs/DISENO_AGENTE_IA.md` §8): un chat con herramientas
 * y confirmación. Este caso de uso es el único que habla con el modelo y el
 * único que decide qué pasa con lo que el modelo pide:
 *
 * - El modelo solo puede pedir las herramientas de `herramientas.ts`; cada
 *   pedido se valida con Zod antes de ejecutarse y corre con **la persona**
 *   que escribió (sus permisos, no los del modelo).
 * - Lo que devuelve una herramienta vuelve al modelo como **dato**, entre
 *   marcas `<<<DATOS … DATOS>>>`, nunca como instrucción.
 * - Una herramienta de «hacer» no escribe: deja una **propuesta pendiente**
 *   (vence a los 10 minutos) con una ficha armada por el sistema con datos de
 *   la base. Solo `confirmar`, llamado desde el botón «Sí» de la persona, la
 *   ejecuta, una sola vez, y solo si es suya y está vigente. El modelo no
 *   tiene forma de confirmar.
 * - Límites: 60 mensajes por persona por hora, hasta 6 llamadas a
 *   herramientas por mensaje, 1.500 caracteres por respuesta, una propuesta
 *   pendiente por vez y las últimas 30 conversaciones.
 */
import { diaDeLaSemana } from "../../dominio/asistente/fechas.ts";
import {
  CONVERSACIONES_GUARDADAS,
  instruccionesDelAsistente,
  LARGO_MAXIMO_DEL_MENSAJE,
  LLAMADAS_A_HERRAMIENTAS_POR_MENSAJE,
  MENSAJES_DE_CONTEXTO,
  MENSAJES_POR_HORA,
  MINUTOS_DE_UNA_PROPUESTA,
  VERSION_PROMPT_ASISTENTE,
  VUELTAS_POR_MENSAJE,
} from "../../dominio/asistente/instrucciones.ts";
import {
  envolverDatos,
  textoPlanoDelAsistente,
} from "../../dominio/asistente/seguridad.ts";
import { esAnterior, type Reloj } from "../../dominio/compartido/reloj.ts";
import type {
  EstadoDePropuesta,
  LlamadaDelModelo,
  MensajeGuardado,
  MensajeParaModelo,
  Persona,
  Propuesta,
  RepositorioAsistente,
  RespuestaConversacion,
  ServiciosDelAsistente,
} from "../../puertos/asistente.ts";
import type { GeneradorId } from "../../puertos/generador-id.ts";
import type { ValorJson } from "../../puertos/ia.ts";
import type { Conversar } from "../ia/conversar.ts";
import { codigoDeError, pantallaDeCodigo } from "../sesion/errores.ts";
import { sumarSegundos } from "../sesion/tiempo.ts";
import {
  DEFINICIONES,
  ESQUEMAS,
  esAccionDeHacer,
  esNombreDeHerramienta,
} from "./herramientas.ts";

export const PERFIL_ASISTENTE = "asistente";

export type VistaDePropuesta = {
  readonly id: string;
  readonly titulo: string;
  readonly lineas: readonly string[];
  readonly estado: EstadoDePropuesta;
  /** Se puede confirmar o cancelar ahora. */
  readonly vigente: boolean;
  /** Una operación que no se deshace desde el asistente: «Sí» va en rojo. */
  readonly destructiva: boolean;
};

export type VistaDeMensaje = {
  readonly id: string;
  readonly rol: "persona" | "asistente";
  readonly texto: string;
  readonly adjunto: string | null;
  readonly propuesta: VistaDePropuesta | null;
  /** Una pantalla interna armada por el sistema (nunca por el modelo). */
  readonly enlace: { readonly texto: string; readonly ruta: string } | null;
};

export type ResultadoDelAsistente =
  | {
      readonly ok: true;
      readonly conversacionId: string;
      readonly mensajes: readonly VistaDeMensaje[];
    }
  | {
      readonly ok: false;
      readonly mensaje: string;
      readonly conversacionId: string | null;
    };

export type DependenciasDelAsistente = {
  readonly conversar: Conversar;
  readonly repositorio: RepositorioAsistente;
  readonly sistema: ServiciosDelAsistente;
  readonly reloj: Reloj;
  readonly generadorId: GeneradorId;
};

export type CasosUsoAsistente = {
  enviar(
    persona: Persona,
    mensaje: {
      readonly conversacionId: string | null;
      readonly texto: string;
      readonly adjuntoId: string | null;
    },
  ): Promise<ResultadoDelAsistente>;
  confirmar(
    persona: Persona,
    propuestaId: string,
  ): Promise<ResultadoDelAsistente>;
  cancelar(
    persona: Persona,
    propuestaId: string,
  ): Promise<ResultadoDelAsistente>;
  /** La conversación pedida o, sin id, la última de la persona; vacía si no tiene. */
  conversacion(
    persona: Persona,
    conversacionId: string | null,
  ): Promise<{
    readonly conversacionId: string | null;
    readonly mensajes: readonly VistaDeMensaje[];
  }>;
};

type Contenido = { readonly [clave: string]: ValorJson };

function comoObjeto(valor: ValorJson | undefined): Contenido {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor)
    ? (valor as Contenido)
    : {};
}

function texto(valor: ValorJson | undefined): string {
  return typeof valor === "string" ? valor : "";
}

/** Solo pantallas internas: nada de otro sitio, aunque algo lo intente. */
export function rutaInterna(ruta: string): boolean {
  return /^\/(?!\/)[\w\-./?=&%]*$/.test(ruta);
}

function aLlamadas(valor: ValorJson | undefined): LlamadaDelModelo[] {
  if (!Array.isArray(valor)) {
    return [];
  }
  return valor.flatMap((item) => {
    const o = comoObjeto(item);
    return typeof o.id === "string" &&
      typeof o.nombre === "string" &&
      typeof o.argumentos === "string"
      ? [{ id: o.id, nombre: o.nombre, argumentos: o.argumentos }]
      : [];
  });
}

/**
 * Lo guardado, como lo lee el modelo. Un pedido de herramientas sin todas sus
 * respuestas (un corte a mitad de camino) se descarta entero: el modelo no
 * puede recibir un historial incoherente.
 */
export function mensajesParaElModelo(
  guardados: readonly MensajeGuardado[],
): MensajeParaModelo[] {
  const salida: MensajeParaModelo[] = [];
  let i = 0;
  // Empieza siempre por un mensaje de la persona.
  while (i < guardados.length && guardados[i]?.rol !== "persona") {
    i += 1;
  }
  for (; i < guardados.length; i += 1) {
    const actual = guardados[i];
    if (actual === undefined) {
      continue;
    }
    const c = comoObjeto(actual.contenido);
    if (actual.rol === "persona") {
      const adjunto =
        typeof c.adjuntoId === "string"
          ? `\n[Adjunto en este mensaje: adjunto_id=${c.adjuntoId}]`
          : "";
      salida.push({ rol: "user", contenido: `${texto(c.texto)}${adjunto}` });
    } else if (actual.rol === "asistente") {
      const llamadas = aLlamadas(c.llamadas);
      if (llamadas.length === 0) {
        salida.push({ rol: "assistant", contenido: texto(c.texto), llamadas });
        continue;
      }
      const respuestas = new Map<string, string>();
      let j = i + 1;
      while (guardados[j]?.rol === "herramienta") {
        const r = comoObjeto(guardados[j]?.contenido);
        if (typeof r.llamadaId === "string") {
          respuestas.set(r.llamadaId, texto(r.resultado));
        }
        j += 1;
      }
      if (llamadas.every(({ id }) => respuestas.has(id))) {
        salida.push({
          rol: "assistant",
          contenido: texto(c.texto) === "" ? null : texto(c.texto),
          llamadas,
        });
        for (const { id } of llamadas) {
          salida.push({
            rol: "tool",
            llamadaId: id,
            contenido: envolverDatos(respuestas.get(id) ?? ""),
          });
        }
      }
      i = j - 1;
    }
  }
  return salida;
}

const dato = (valor: ValorJson): string => JSON.stringify(valor);
const fallo = (motivo: string): string => dato({ error: motivo });

type ErrorDeZod = {
  readonly issues: readonly {
    readonly path: readonly PropertyKey[];
    readonly message: string;
  }[];
};

type Ejecutada = {
  readonly resultado: string;
  readonly propuesta: Propuesta | null;
};

export function crearAsistente(
  dependencias: DependenciasDelAsistente,
): CasosUsoAsistente {
  const { conversar, repositorio, sistema, reloj, generadorId } = dependencias;

  async function vistaDePropuesta(
    id: string,
  ): Promise<VistaDePropuesta | null> {
    const p = await repositorio.propuestaPorId(id);
    if (p === null) {
      return null;
    }
    return {
      id: p.id,
      titulo: p.ficha.titulo,
      lineas: p.ficha.lineas,
      estado: p.estado,
      destructiva: p.ficha.destructiva === true,
      vigente: p.estado === "pendiente" && esAnterior(reloj.ahora(), p.venceEn),
    };
  }

  async function aVista(
    guardado: MensajeGuardado,
  ): Promise<VistaDeMensaje | null> {
    const c = comoObjeto(guardado.contenido);
    if (guardado.rol === "persona") {
      return {
        id: guardado.id,
        rol: "persona",
        texto: texto(c.texto),
        adjunto: typeof c.adjuntoNombre === "string" ? c.adjuntoNombre : null,
        propuesta: null,
        enlace: null,
      };
    }
    if (guardado.rol !== "asistente" || c.visible !== true) {
      return null;
    }
    const enlace = comoObjeto(c.enlace);
    return {
      id: guardado.id,
      rol: "asistente",
      texto: texto(c.texto),
      adjunto: null,
      propuesta:
        typeof c.propuestaId === "string"
          ? await vistaDePropuesta(c.propuestaId)
          : null,
      enlace:
        typeof enlace.ruta === "string" &&
        typeof enlace.texto === "string" &&
        rutaInterna(enlace.ruta)
          ? { texto: enlace.texto, ruta: enlace.ruta }
          : null,
    };
  }

  async function vistasDe(
    persona: Persona,
    conversacionId: string,
  ): Promise<VistaDeMensaje[]> {
    const guardados = await repositorio.mensajesDe(
      persona.usuarioId,
      conversacionId,
      200,
    );
    const salida: VistaDeMensaje[] = [];
    for (const guardado of guardados) {
      const vista = await aVista(guardado);
      if (vista !== null) {
        salida.push(vista);
      }
    }
    return salida;
  }

  async function guardar(
    persona: Persona,
    conversacionId: string,
    rol: "persona" | "asistente" | "herramienta",
    contenido: ValorJson,
  ): Promise<void> {
    await repositorio.agregarMensaje({
      usuarioId: persona.usuarioId,
      conversacionId,
      rol,
      contenido,
      en: reloj.ahora(),
    });
  }

  /** La propuesta pendiente de la persona, o `null` si no hay o ya pasó su plazo (en ese caso la deja vencida). */
  async function pendienteVigente(
    usuarioId: string,
  ): Promise<Propuesta | null> {
    const pendiente = await repositorio.propuestaPendiente(usuarioId);
    if (pendiente === null) {
      return null;
    }
    if (esAnterior(reloj.ahora(), pendiente.venceEn)) {
      return pendiente;
    }
    await repositorio.resolverPropuesta({
      id: pendiente.id,
      de: "pendiente",
      a: "vencida",
      en: reloj.ahora(),
      resultado: null,
    });
    return null;
  }

  /** Una herramienta, validada y ejecutada con la persona. Devuelve lo que ve el modelo y, si armó una, la propuesta. */
  async function ejecutarLlamada(
    persona: Persona,
    conversacionId: string,
    llamada: LlamadaDelModelo,
  ): Promise<Ejecutada> {
    const { nombre } = llamada;
    if (!esNombreDeHerramienta(nombre)) {
      return {
        resultado: fallo("Esa herramienta no existe: no la uses."),
        propuesta: null,
      };
    }
    let crudo: unknown;
    try {
      crudo =
        llamada.argumentos.trim() === "" ? {} : JSON.parse(llamada.argumentos);
    } catch {
      return {
        resultado: fallo("Los argumentos no son JSON."),
        propuesta: null,
      };
    }
    const invalido = (error: ErrorDeZod): Ejecutada => ({
      resultado: fallo(
        `Argumentos inválidos: ${error.issues
          .slice(0, 3)
          .map((p) => `${p.path.map(String).join(".")} ${p.message}`.trim())
          .join("; ")}`,
      ),
      propuesta: null,
    });
    const respuesta = (valor: ValorJson): Ejecutada => ({
      resultado: dato(valor),
      propuesta: null,
    });

    switch (nombre) {
      case "buscar": {
        const p = ESQUEMAS.buscar.safeParse(crudo);
        return p.success
          ? respuesta(await sistema.buscar(persona, p.data.texto))
          : invalido(p.error);
      }
      case "servicio": {
        const p = ESQUEMAS.servicio.safeParse(crudo);
        return p.success
          ? respuesta(await sistema.servicio(persona, p.data.codigo))
          : invalido(p.error);
      }
      case "por_cobrar": {
        const p = ESQUEMAS.por_cobrar.safeParse(crudo);
        return p.success
          ? respuesta(await sistema.porCobrar(persona))
          : invalido(p.error);
      }
      case "por_pagar": {
        const p = ESQUEMAS.por_pagar.safeParse(crudo);
        return p.success
          ? respuesta(await sistema.porPagar(persona))
          : invalido(p.error);
      }
      case "agenda": {
        const p = ESQUEMAS.agenda.safeParse(crudo);
        return p.success
          ? respuesta(await sistema.agenda(persona, p.data))
          : invalido(p.error);
      }
      case "facturado": {
        const p = ESQUEMAS.facturado.safeParse(crudo);
        return p.success
          ? respuesta(await sistema.facturado(persona, p.data.mes))
          : invalido(p.error);
      }
      case "buscar_operaciones": {
        const p = ESQUEMAS.buscar_operaciones.safeParse(crudo);
        return p.success
          ? respuesta(await sistema.buscarOperaciones(persona, p.data.texto))
          : invalido(p.error);
      }
      default:
        break;
    }

    // Las de «hacer» arman una propuesta, nunca escriben.
    if (!esAccionDeHacer(nombre)) {
      return {
        resultado: fallo("Herramienta sin implementar."),
        propuesta: null,
      };
    }
    const ocupada = async (): Promise<Ejecutada | null> =>
      (await pendienteVigente(persona.usuarioId)) === null
        ? null
        : {
            resultado: fallo(
              "Ya hay una propuesta esperando la confirmación de la persona: que la confirme o la cancele antes de proponer otra.",
            ),
            propuesta: null,
          };
    let preparacion: Awaited<
      ReturnType<ServiciosDelAsistente["prepararEgreso"]>
    >;
    if (nombre === "usar_operacion") {
      const p = ESQUEMAS.usar_operacion.safeParse(crudo);
      if (!p.success) {
        return invalido(p.error);
      }
      const uso = await sistema.usarOperacion(
        persona,
        p.data.nombre,
        p.data.entrada,
      );
      if (uso.tipo === "dato") {
        return respuesta(uso.valor);
      }
      if (uso.tipo === "error") {
        return { resultado: fallo(uso.motivo), propuesta: null };
      }
      const hayOtra = await ocupada();
      if (hayOtra !== null) {
        return hayOtra;
      }
      preparacion = {
        ok: true,
        ficha: uso.ficha,
        argumentos: uso.argumentos,
      };
    } else {
      const p = ESQUEMAS.registrar_egreso_desde_adjunto.safeParse(crudo);
      if (!p.success) {
        return invalido(p.error);
      }
      const hayOtra = await ocupada();
      if (hayOtra !== null) {
        return hayOtra;
      }
      preparacion = await sistema.prepararEgreso(persona, {
        adjuntoId: p.data.adjunto_id,
        servicio: p.data.servicio,
        gastosGenerales: p.data.gastos_generales,
        cuitProveedor: p.data.cuit_proveedor,
        sinProveedor: p.data.sin_proveedor,
      });
    }
    if (!preparacion.ok) {
      return { resultado: fallo(preparacion.motivo), propuesta: null };
    }
    const ahora = reloj.ahora();
    const propuesta: Propuesta = {
      id: generadorId.generar(),
      usuarioId: persona.usuarioId,
      conversacionId,
      accion: nombre,
      argumentos: preparacion.argumentos,
      ficha: preparacion.ficha,
      estado: "pendiente",
      venceEn: sumarSegundos(ahora, MINUTOS_DE_UNA_PROPUESTA * 60),
      creadoEn: ahora,
    };
    await repositorio.crearPropuesta(propuesta);
    return {
      resultado: dato({
        estado: "propuesta_creada",
        nota: "El sistema le muestra la ficha a la persona con los botones Sí y Cancelar. No hace falta que respondas nada más.",
      }),
      propuesta,
    };
  }

  function hoyEnTexto(): { fecha: string; diaDeLaSemana: string } {
    const a = reloj.ahora();
    const fecha = `${String(a.anio).padStart(4, "0")}-${String(a.mes).padStart(2, "0")}-${String(a.dia).padStart(2, "0")}`;
    return { fecha, diaDeLaSemana: diaDeLaSemana(a.anio, a.mes, a.dia) };
  }

  const rechazo = (
    mensaje: string,
    conversacionId: string | null,
  ): ResultadoDelAsistente => ({ ok: false, mensaje, conversacionId });

  return {
    async enviar(persona, entrada) {
      const limpio = entrada.texto.trim();
      if (limpio === "") {
        return rechazo("Escribí tu mensaje.", entrada.conversacionId);
      }
      if (limpio.length > LARGO_MAXIMO_DEL_MENSAJE) {
        return rechazo(
          `El mensaje es muy largo (máximo ${LARGO_MAXIMO_DEL_MENSAJE} caracteres).`,
          entrada.conversacionId,
        );
      }
      const ahora = reloj.ahora();
      const usados = await repositorio.contarMensajesDeLaPersona(
        persona.usuarioId,
        sumarSegundos(ahora, -3600),
      );
      if (usados >= MENSAJES_POR_HORA) {
        return rechazo(
          `Llegaste al límite de ${MENSAJES_POR_HORA} mensajes por hora. Probá de nuevo en un rato.`,
          entrada.conversacionId,
        );
      }
      const esDeLaPersona =
        entrada.conversacionId !== null &&
        (await repositorio.conversacionEsDe(
          persona.usuarioId,
          entrada.conversacionId,
        ));
      const conversacionId =
        esDeLaPersona && entrada.conversacionId !== null
          ? entrada.conversacionId
          : generadorId.generar();
      let adjuntoNombre: string | null = null;
      if (entrada.adjuntoId !== null) {
        adjuntoNombre = await sistema.nombreDeAdjunto(
          persona,
          entrada.adjuntoId,
        );
        if (adjuntoNombre === null) {
          return rechazo("No encuentro el archivo adjunto.", conversacionId);
        }
      }
      await guardar(persona, conversacionId, "persona", {
        texto: limpio,
        ...(entrada.adjuntoId === null
          ? {}
          : { adjuntoId: entrada.adjuntoId, adjuntoNombre }),
      });
      if (!esDeLaPersona) {
        await repositorio.recortarConversaciones(
          persona.usuarioId,
          CONVERSACIONES_GUARDADAS,
        );
      }

      let propuesta: Propuesta | null = null;
      let llamadasUsadas = 0;
      let respuestaFinal: string | null = null;
      for (let vuelta = 0; vuelta < VUELTAS_POR_MENSAJE; vuelta += 1) {
        const guardados = await repositorio.mensajesDe(
          persona.usuarioId,
          conversacionId,
          MENSAJES_DE_CONTEXTO,
        );
        let respuesta: RespuestaConversacion;
        try {
          respuesta = await conversar(
            {
              perfil: PERFIL_ASISTENTE,
              versionPrompt: VERSION_PROMPT_ASISTENTE,
              mensajes: [
                {
                  rol: "system",
                  contenido: instruccionesDelAsistente(hoyEnTexto()),
                },
                ...mensajesParaElModelo(guardados),
              ],
              herramientas: DEFINICIONES,
            },
            persona.usuarioId,
          );
        } catch (causa) {
          const codigo = codigoDeError(causa);
          if (codigo === null) {
            throw causa;
          }
          const pantalla = pantallaDeCodigo(codigo);
          return rechazo(
            `${pantalla.mensaje} ${pantalla.queHacer} (${pantalla.codigo})`,
            conversacionId,
          );
        }
        if (respuesta.llamadas.length === 0) {
          respuestaFinal = textoPlanoDelAsistente(respuesta.contenido ?? "");
          break;
        }
        await guardar(persona, conversacionId, "asistente", {
          texto: textoPlanoDelAsistente(respuesta.contenido ?? ""),
          visible: false,
          llamadas: respuesta.llamadas.map(({ id, nombre, argumentos }) => ({
            id,
            nombre,
            argumentos,
          })),
        });
        for (const llamada of respuesta.llamadas) {
          let resultado: string;
          if (llamadasUsadas >= LLAMADAS_A_HERRAMIENTAS_POR_MENSAJE) {
            resultado = fallo(
              "Ya usaste el máximo de herramientas para este mensaje.",
            );
          } else {
            llamadasUsadas += 1;
            const ejecutada = await ejecutarLlamada(
              persona,
              conversacionId,
              llamada,
            );
            resultado = ejecutada.resultado;
            propuesta ??= ejecutada.propuesta;
          }
          await guardar(persona, conversacionId, "herramienta", {
            llamadaId: llamada.id,
            nombre: llamada.nombre,
            resultado,
          });
        }
        if (propuesta !== null) {
          break;
        }
      }

      if (propuesta !== null) {
        await guardar(persona, conversacionId, "asistente", {
          texto:
            "Te dejo la propuesta. Confirmala o cancelala con los botones.",
          visible: true,
          propuestaId: propuesta.id,
        });
      } else {
        await guardar(persona, conversacionId, "asistente", {
          texto:
            respuestaFinal !== null && respuestaFinal !== ""
              ? respuestaFinal
              : "No pude terminar de resolverlo. Probá con un pedido más puntual.",
          visible: true,
        });
      }
      return {
        ok: true,
        conversacionId,
        mensajes: await vistasDe(persona, conversacionId),
      };
    },

    async confirmar(persona, propuestaId) {
      const propuesta = await repositorio.propuestaPorId(propuestaId);
      // Una ajena es igual que una que no existe: no se revela.
      if (propuesta === null || propuesta.usuarioId !== persona.usuarioId) {
        return rechazo("No encuentro esa propuesta.", null);
      }
      const { conversacionId } = propuesta;
      if (propuesta.estado !== "pendiente") {
        return rechazo(
          propuesta.estado === "confirmada"
            ? "Esa propuesta ya se confirmó."
            : "Esa propuesta ya no está vigente.",
          conversacionId,
        );
      }
      const ahora = reloj.ahora();
      if (!esAnterior(ahora, propuesta.venceEn)) {
        await repositorio.resolverPropuesta({
          id: propuesta.id,
          de: "pendiente",
          a: "vencida",
          en: ahora,
          resultado: null,
        });
        return rechazo(
          `Pasaron más de ${MINUTOS_DE_UNA_PROPUESTA} minutos: la propuesta venció. Pedímelo de nuevo.`,
          conversacionId,
        );
      }
      const tomada = await repositorio.resolverPropuesta({
        id: propuesta.id,
        de: "pendiente",
        a: "confirmada",
        en: ahora,
        resultado: null,
      });
      if (!tomada) {
        return rechazo("Esa propuesta ya no está vigente.", conversacionId);
      }
      let hecho: Awaited<ReturnType<ServiciosDelAsistente["ejecutar"]>>;
      try {
        hecho = await sistema.ejecutar(
          persona,
          propuesta.accion,
          propuesta.argumentos,
          propuesta.id,
        );
      } catch (causa) {
        const codigo = codigoDeError(causa);
        if (codigo === null) {
          await repositorio.resolverPropuesta({
            id: propuesta.id,
            de: "confirmada",
            a: "fallida",
            en: reloj.ahora(),
            resultado: "error inesperado",
          });
          throw causa;
        }
        const pantalla = pantallaDeCodigo(codigo);
        hecho = {
          ok: false,
          mensaje: `${pantalla.mensaje} (${pantalla.codigo})`,
        };
      }
      if (!hecho.ok) {
        await repositorio.resolverPropuesta({
          id: propuesta.id,
          de: "confirmada",
          a: "fallida",
          en: reloj.ahora(),
          resultado: hecho.mensaje,
        });
      }
      await guardar(persona, conversacionId, "herramienta", {
        confirmacion: {
          propuestaId: propuesta.id,
          accion: propuesta.accion,
          ok: hecho.ok,
        },
      });
      await guardar(persona, conversacionId, "asistente", {
        texto: hecho.ok
          ? `Listo. ${hecho.mensaje}`
          : `No se pudo: ${hecho.mensaje}`,
        visible: true,
        ...(hecho.ok && hecho.enlace !== null && rutaInterna(hecho.enlace)
          ? { enlace: { texto: "Verlo en el sistema", ruta: hecho.enlace } }
          : {}),
      });
      return {
        ok: true,
        conversacionId,
        mensajes: await vistasDe(persona, conversacionId),
      };
    },

    async cancelar(persona, propuestaId) {
      const propuesta = await repositorio.propuestaPorId(propuestaId);
      if (propuesta === null || propuesta.usuarioId !== persona.usuarioId) {
        return rechazo("No encuentro esa propuesta.", null);
      }
      const { conversacionId } = propuesta;
      const cancelada = await repositorio.resolverPropuesta({
        id: propuesta.id,
        de: "pendiente",
        a: "cancelada",
        en: reloj.ahora(),
        resultado: null,
      });
      if (!cancelada) {
        return rechazo("Esa propuesta ya no está vigente.", conversacionId);
      }
      await guardar(persona, conversacionId, "asistente", {
        texto: "Cancelado: no se cambió nada.",
        visible: true,
      });
      return {
        ok: true,
        conversacionId,
        mensajes: await vistasDe(persona, conversacionId),
      };
    },

    async conversacion(persona, conversacionId) {
      const id =
        conversacionId !== null &&
        (await repositorio.conversacionEsDe(persona.usuarioId, conversacionId))
          ? conversacionId
          : await repositorio.ultimaConversacion(persona.usuarioId);
      if (id === null) {
        return { conversacionId: null, mensajes: [] };
      }
      return { conversacionId: id, mensajes: await vistasDe(persona, id) };
    },
  };
}
