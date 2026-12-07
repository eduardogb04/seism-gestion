import { z } from "zod";
import { camposDe } from "../../casos-uso/abm/definicion.ts";
import { EGRESOS } from "../../casos-uso/abm/egresos.ts";
import {
  registrarDocumento,
  validarArchivo,
} from "../../casos-uso/documentos/documentos.ts";
import { exigirAdministrador as exigirAdministradorActivo } from "../../casos-uso/usuarios/reglas.ts";
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import { parsearImporte } from "../../dominio/compartido/importe.ts";
import {
  PERIODICIDADES,
  TIPOS_DE_OBLIGACION,
} from "../../dominio/impuestos/obligaciones.ts";
import {
  armado,
  auditoriaDeAlta,
  auditoriaDeCambio,
  generarVencimientosFiscales,
} from "../../infraestructura/arranque/armado.ts";
import { armarPaquete, prepararCierre } from "../cierre-de-mes.ts";
import { leerImpuestosDelMes } from "../impuestos.ts";
import {
  ANIO_FISCAL,
  fechaFiscal,
  ID_FISCAL,
  listarVencimientos,
} from "../obligaciones.ts";
import {
  aceptado,
  ESQUEMA_DE_MES,
  exigirAdministrador,
  jsonPlano,
  rechazoDeMensaje,
} from "./ayudas.ts";
import { entradaDeCampos, escritoDeCampos } from "./campos.ts";
import {
  definirOperacion,
  type Operacion,
  RechazoPorCampos,
} from "./operacion.ts";

const numeroOpcional = (hasta: number) =>
  z
    .union([z.literal(""), z.coerce.number().int().min(1).max(hasta)])
    .optional();

export const guardarObligacion = definirOperacion({
  nombre: "impuestos.guardar_obligacion",
  descripcion:
    "Crea o edita una obligación fiscal (por id). Recibe nombre, tipo, periodicidad, día por defecto, mes anual y estado activo. Un día vacío deja la obligación sin vencimientos automáticos.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      id: ID_FISCAL.optional(),
      nombre: z.string().trim().min(1, "Escribí el nombre.").max(120),
      tipo: z.enum(TIPOS_DE_OBLIGACION),
      periodicidad: z.enum(PERIODICIDADES),
      dia: numeroOpcional(31),
      mesAnual: numeroOpcional(12),
      activa: z.enum(["si", "no"]),
    })
    .strict(),
  async ejecutar(llamador, { id, dia, mesAnual, activa, ...campos }) {
    exigirAdministrador(llamador);
    const { actor } = llamador;
    const diaPorDefecto = dia || null;
    const mes = campos.periodicidad === "anual" ? mesAnual || null : null;
    if (
      campos.periodicidad === "anual" &&
      diaPorDefecto !== null &&
      mes === null
    ) {
      throw new RechazoPorCampos({
        mesAnual: "Elegí el mes de vencimiento anual.",
      });
    }
    const ahora = new Date();
    const data = {
      ...campos,
      dia: diaPorDefecto,
      mesAnual: mes,
      activa: activa === "si",
    };
    return armado().conRepositorios(async ({ db, repos }) => {
      await exigirAdministradorActivo(repos.usuarios, actor);
      if (id === undefined) {
        return db.obligacion.create({
          data: { ...data, ...auditoriaDeAlta(actor, ahora) },
          select: { id: true },
        });
      }
      const cambio = await db.obligacion.updateMany({
        where: { id },
        data: { ...data, ...auditoriaDeCambio(actor, ahora) },
      });
      if (cambio.count === 0)
        throw nuevoError(catalogo.DOM_0009, { entidad: "Obligación", id });
      return { id };
    });
  },
});

export const generarVencimientos = definirOperacion({
  nombre: "impuestos.generar_vencimientos",
  descripcion:
    "Genera los vencimientos fiscales de un año por sus períodos, sin duplicar ni modificar los que ya existen.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({ anio: ANIO_FISCAL }).strict(),
  async ejecutar(llamador, { anio }) {
    exigirAdministrador(llamador);
    return armado().conRepositorios(async ({ db, repos }) => {
      await exigirAdministradorActivo(repos.usuarios, llamador.actor);
      return generarVencimientosFiscales(llamador.actor, db, new Date(), {
        anio,
      });
    });
  },
});

export const listarVencimientosFiscales = definirOperacion({
  nombre: "impuestos.listar_vencimientos",
  descripcion:
    "Lista los vencimientos fiscales del año, con los estados de presentación y pago.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object({ anio: ANIO_FISCAL }).strict(),
  async ejecutar(llamador, { anio }) {
    exigirAdministrador(llamador);
    return jsonPlano(await listarVencimientos(anio));
  },
});

export const editarVencimiento = definirOperacion({
  nombre: "impuestos.editar_vencimiento",
  descripcion:
    "Corrige la fecha de vencimiento y la moneda e importe opcional a pagar de una obligación fiscal.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      id: ID_FISCAL,
      fecha: z.iso.date("Elegí una fecha válida."),
      importe: z.string().trim().max(30).optional(),
      moneda: z.enum(["ARS", "USD"]).default("ARS"),
    })
    .strict(),
  async ejecutar(llamador, { id, fecha, importe, moneda }) {
    exigirAdministrador(llamador);
    const { actor } = llamador;
    const leido = importe ? parsearImporte(importe, moneda) : null;
    if (
      leido !== null &&
      (!leido.ok ||
        leido.valor.centavos < 0n ||
        leido.valor.centavos > 9_223_372_036_854_775_807n)
    ) {
      throw new RechazoPorCampos({
        importe: "Escribí un importe válido y mayor o igual a cero.",
      });
    }
    return armado().conRepositorios(async ({ db, repos }) => {
      await exigirAdministradorActivo(repos.usuarios, actor);
      const cambio = await db.obligacionVencimiento.updateMany({
        where: { id },
        data: {
          fecha: fechaFiscal(fecha),
          importeCentavos: leido?.valor.centavos ?? null,
          importeMoneda: leido?.valor.moneda ?? null,
          ...auditoriaDeCambio(actor, new Date()),
        },
      });
      if (cambio.count === 0)
        throw nuevoError(catalogo.DOM_0009, { entidad: "Vencimiento", id });
      return { id };
    });
  },
});

export const presentarVencimiento = definirOperacion({
  nombre: "impuestos.presentar_vencimiento",
  descripcion:
    "Marca el vencimiento fiscal como presentado en la fecha indicada y adjunta, si se provee, el acuse.",
  tipo: "escritura",
  usaIa: false,
  adjunto: "opcional",
  entrada: z
    .object({ id: ID_FISCAL, fecha: z.iso.date("Elegí una fecha válida.") })
    .strict(),
  async ejecutar(llamador, { id, fecha }, archivo) {
    exigirAdministrador(llamador);
    const { actor } = llamador;
    const validado = archivo === null ? null : validarArchivo(archivo);
    if (validado !== null && !validado.ok) {
      throw new RechazoPorCampos({ archivo: validado.mensaje });
    }
    return armado().conRepositorios(async ({ db, repos, adjuntos }) => {
      await exigirAdministradorActivo(repos.usuarios, actor);
      const cambio = await db.obligacionVencimiento.updateMany({
        where: { id, presentadoEn: null },
        data: {
          presentadoEn: fechaFiscal(fecha),
          presentadoPorId: actor.usuarioId,
          ...auditoriaDeCambio(actor, new Date()),
        },
      });
      if (
        cambio.count === 0 &&
        !(await db.obligacionVencimiento.findUnique({
          where: { id },
          select: { id: true },
        }))
      ) {
        throw nuevoError(catalogo.DOM_0009, { entidad: "Vencimiento", id });
      }
      if (cambio.count > 0 && validado !== null) {
        const acuseId = await registrarDocumento(
          actor,
          repos,
          adjuntos,
          validado.archivo,
        );
        await db.obligacionVencimiento.update({
          where: { id },
          data: { acuseId },
        });
      }
      return { id };
    });
  },
});

export const pagarVencimiento = definirOperacion({
  nombre: "impuestos.pagar_vencimiento",
  descripcion: "Marca un vencimiento fiscal como pagado sin crear un egreso.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({ id: ID_FISCAL }).strict(),
  async ejecutar(llamador, { id }) {
    exigirAdministrador(llamador);
    const { actor } = llamador;
    const ahora = new Date();
    return armado().conRepositorios(async ({ db, repos }) => {
      await exigirAdministradorActivo(repos.usuarios, actor);
      const cambio = await db.obligacionVencimiento.updateMany({
        where: { id, pagadoEn: null },
        data: { pagadoEn: ahora, ...auditoriaDeCambio(actor, ahora) },
      });
      if (
        cambio.count === 0 &&
        !(await db.obligacionVencimiento.findUnique({
          where: { id },
          select: { id: true },
        }))
      ) {
        throw nuevoError(catalogo.DOM_0009, { entidad: "Vencimiento", id });
      }
      return { id };
    });
  },
});

const camposEgreso = camposDe(EGRESOS);

export const crearEgresoDeObligacion = definirOperacion({
  nombre: "impuestos.crear_egreso",
  descripcion:
    "Da de alta un egreso y lo vincula al vencimiento fiscal indicado, que queda pagado. Recibe los mismos campos que el alta de egresos y el id del vencimiento.",
  tipo: "escritura",
  usaIa: false,
  adjunto: "opcional",
  entrada: entradaDeCampos(camposEgreso, { vencimientoId: ID_FISCAL }),
  async ejecutar(llamador, entrada, archivo) {
    exigirAdministrador(llamador);
    const { actor } = llamador;
    return armado().conRepositorios(async ({ db, repos, abm }) => {
      await exigirAdministradorActivo(repos.usuarios, actor);
      const ahora = new Date();
      const id = String(entrada.vencimientoId);
      const cambio = await db.obligacionVencimiento.updateMany({
        where: { id, pagadoEn: null },
        data: { pagadoEn: ahora, ...auditoriaDeCambio(actor, ahora) },
      });
      if (cambio.count === 0) {
        throw rechazoDeMensaje(
          "El vencimiento ya está pagado o no está disponible.",
        );
      }
      const { registro } = aceptado(
        await abm.crear(
          actor,
          EGRESOS,
          escritoDeCampos(camposEgreso, entrada),
          archivo,
        ),
      );
      const egresoId = String(registro.valor.id);
      await db.obligacionVencimiento.update({
        where: { id },
        data: { egresoId },
      });
      return { id: egresoId };
    });
  },
});

export const revisarCierre = definirOperacion({
  nombre: "impuestos.revisar_cierre",
  descripcion:
    "Lista lo que falta para cerrar un mes y avisa si el paquete va a incluir solo enlaces a comprobantes.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object({ mes: ESQUEMA_DE_MES }).strict(),
  async ejecutar(llamador, { mes }) {
    exigirAdministrador(llamador);
    const { faltantes, soloLibros } = await prepararCierre(
      await leerImpuestosDelMes(mes),
    );
    return { faltantes, soloLibros };
  },
});

export const cerrarMes = definirOperacion({
  nombre: "impuestos.cerrar_mes",
  descripcion:
    "Guarda un nuevo ZIP contable y registra el cierre del mes sin congelar datos. Si hay faltantes, requiere aceptarFaltantes.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      mes: ESQUEMA_DE_MES,
      aceptarFaltantes: z.boolean().default(false),
    })
    .strict(),
  async ejecutar(llamador, { mes, aceptarFaltantes }) {
    exigirAdministrador(llamador);
    const { actor } = llamador;
    const datos = await leerImpuestosDelMes(mes);
    const revision = await prepararCierre(datos);
    const exigirConformidad = (cantidad: number) => {
      if (!aceptarFaltantes && cantidad > 0)
        throw rechazoDeMensaje(
          "Hay faltantes. Volvé a revisar el cierre y confirmá que querés cerrar igual.",
        );
    };
    exigirConformidad(revision.faltantes.length);
    const { zip, soloLibros, faltantes } = await armarPaquete(datos, revision);
    return armado().conRepositorios(async ({ db, repos, adjuntos }) => {
      await exigirAdministradorActivo(repos.usuarios, actor);
      const documentoId = await registrarDocumento(actor, repos, adjuntos, {
        nombre: `Cierre-${mes}.zip`,
        tipoMime: "application/zip",
        bytes: zip,
      });
      const ahora = new Date();
      return db.cierreDeMes.create({
        data: {
          periodo: mes,
          cerradoEn: ahora,
          cerradoPorId: actor.usuarioId,
          documentoId,
          cantidadFaltantes: faltantes.length,
          soloLibros,
          ...auditoriaDeAlta(actor, ahora),
        },
        select: {
          id: true,
          documentoId: true,
          cantidadFaltantes: true,
          soloLibros: true,
        },
      });
    });
  },
});

export const OPERACIONES_DE_OBLIGACIONES: readonly Operacion[] = [
  guardarObligacion,
  generarVencimientos,
  listarVencimientosFiscales,
  editarVencimiento,
  presentarVencimiento,
  pagarVencimiento,
  crearEgresoDeObligacion,
  revisarCierre,
  cerrarMes,
];
