/**
 * Operaciones de datos para analítica (O7, DISENO_CONECTOR_MCP §4 ter): que la
 * IA de cada persona traiga datos y arme tableros ESTÁTICOS. Las cuentas de
 * plata las hace el sistema con sus reglas (`datos.resumir`); la IA nunca las
 * rehace. No hay SQL libre: todo se valida contra el diccionario.
 */

import { z } from "zod";
import {
  CAMPOS_DE_CONSULTA,
  ESQUEMA_DE_CONSULTA,
  FILAS_DE_EXPORTACION_MAXIMO,
  validarConsulta,
} from "../datos/consulta-nucleo.ts";
import { csvDeConsulta, csvDeResumen } from "../datos/csv-de-datos.ts";
import { diccionarioPara } from "../datos/diccionario.ts";
import { consultarEntidad } from "../datos/entidades.ts";
import { guardarExportacion } from "../datos/exportaciones.ts";
import { resumir } from "../datos/resumen.ts";
import {
  CAMPOS_DE_RESUMEN,
  ESQUEMA_DE_RESUMEN,
} from "../datos/resumen-nucleo.ts";
import { jsonPlano } from "./ayudas.ts";
import {
  definirOperacion,
  type Operacion,
  RechazoPorCampos,
} from "./operacion.ts";

export const describirDatos = definirOperacion({
  nombre: "datos.describir",
  descripcion:
    "Devuelve el diccionario de datos en castellano: las entidades que se pueden consultar con sus campos (tipo, significado, filtros y orden permitidos), las medidas y dimensiones de datos.resumir con su definición exacta, y los operadores válidos. Pedilo primero, antes de consultar o resumir. Solo muestra lo que el rol de quien llama ve en pantalla.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object({}).strict(),
  async ejecutar({ rol }) {
    return jsonPlano(diccionarioPara(rol));
  },
});

export const resumirDatos = definirOperacion({
  nombre: "datos.resumir",
  descripcion:
    "Calcula una medida de plata o de servicios (facturado, cobrado, por_cobrar, egresos, pagado, por_pagar, margen o cantidad_de_servicios) entre dos fechas, agrupada por hasta dos dimensiones y con filtros opcionales. Las cuentas las hace el sistema con las reglas de las pantallas: no las rehagas. Las monedas no se mezclan. Devuelve las filas, los totales por moneda y generadoEl, la fecha y hora para mostrar «datos al ...» en el tablero. Pedí datos.describir antes para ver las definiciones.",
  tipo: "lectura",
  usaIa: false,
  entrada: ESQUEMA_DE_RESUMEN,
  async ejecutar({ rol }, entrada) {
    return jsonPlano(await resumir(rol, entrada));
  },
});

export const consultarDatos = definirOperacion({
  nombre: "datos.consultar",
  descripcion:
    "Trae el detalle fila por fila de una entidad (servicios, cotizaciones, ordenes_de_compra, facturas, cobros, ajustes, egresos, pagos, vencimientos, clientes, proveedores o camiones), con los campos, filtros y orden que pidas, paginado (hasta 500 por página). Solo acepta campos y operadores del diccionario (datos.describir). No trae lo dado de baja. Para totales de plata usá datos.resumir.",
  tipo: "lectura",
  usaIa: false,
  entrada: ESQUEMA_DE_CONSULTA,
  async ejecutar({ rol }, entrada) {
    const consulta = validarConsulta(entrada, rol);
    const pagina = entrada.pagina ?? 1;
    const porPagina = entrada.porPagina ?? 100;
    const { total, filas } = await consultarEntidad(consulta, {
      saltear: (pagina - 1) * porPagina,
      cantidad: porPagina,
    });
    return jsonPlano({
      entidad: consulta.entidad.nombre,
      generadoEl: new Date().toISOString(),
      total,
      pagina,
      porPagina,
      filas,
    });
  },
});

export const exportarDatos = definirOperacion({
  nombre: "datos.exportar",
  descripcion:
    "Genera un archivo CSV (UTF-8, separado por punto y coma, para Excel) con el detalle de una entidad (consulta, sin paginar, hasta 50.000 filas) o con un resumen (resumen), y devuelve un enlace de descarga de un solo uso que vence a los 15 minutos. Pasá exactamente una de las dos: consulta o resumen. Queda registrado en la auditoría. Hoy solo existe el formato csv.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      formato: z.enum(["csv"]),
      consulta: z.object(CAMPOS_DE_CONSULTA).strict().optional(),
      resumen: z.object(CAMPOS_DE_RESUMEN).strict().optional(),
    })
    .strict(),
  async ejecutar(llamador, { formato, consulta, resumen }) {
    if ((consulta === undefined) === (resumen === undefined)) {
      throw new RechazoPorCampos({
        _: "Pasá exactamente una: consulta o resumen.",
      });
    }
    if (consulta !== undefined) {
      const validada = validarConsulta(consulta, llamador.rol);
      const { total, filas } = await consultarEntidad(validada, {
        saltear: 0,
        cantidad: FILAS_DE_EXPORTACION_MAXIMO + 1,
      });
      if (total > FILAS_DE_EXPORTACION_MAXIMO) {
        throw new RechazoPorCampos({
          consulta: `Son ${total} filas y el tope es ${FILAS_DE_EXPORTACION_MAXIMO}. Filtrá más.`,
        });
      }
      return guardarExportacion(llamador, {
        bytes: csvDeConsulta(validada.campos, filas),
        formato,
        filas: filas.length,
        que: `consulta:${validada.entidad.nombre}`,
      });
    }
    const pedido = ESQUEMA_DE_RESUMEN.parse(resumen);
    const resultado = await resumir(llamador.rol, pedido);
    return guardarExportacion(llamador, {
      bytes: csvDeResumen(pedido.agrupar_por ?? [], resultado.filas),
      formato,
      filas: resultado.filas.length,
      que: `resumen:${pedido.medida}`,
    });
  },
});

export const OPERACIONES_DE_DATOS: readonly Operacion[] = [
  describirDatos,
  resumirDatos,
  consultarDatos,
  exportarDatos,
];
