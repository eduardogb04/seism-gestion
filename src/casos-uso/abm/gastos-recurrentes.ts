/**
 * Gastos recurrentes (R12): servicios, alquileres, seguros... que se repiten.
 * Cada período genera un egreso pendiente (`src/server/gastos-recurrentes.ts`).
 * Pausar es destildar «Activo»; un aumento es editar el importe: rige desde el
 * próximo período que se genere.
 */

import { z } from "zod";
import { MONEDAS } from "../../dominio/compartido/importe.ts";
import { CATEGORIAS_DE_GASTO } from "../../dominio/gastos-recurrentes/categorias.ts";
import {
  FRECUENCIAS,
  proximoVencimiento,
} from "../../dominio/gastos-recurrentes/periodos.ts";
import { rechazosPorServicio } from "../egresos/servicio-del-egreso.ts";
import type { DefinicionAbm } from "./definicion.ts";
import { obligatorio, opcional } from "./validaciones.ts";

const DIA = "Escribí un día entre 1 y 31.";

export const GASTOS_RECURRENTES: DefinicionAbm<"GastoRecurrente"> = {
  entidad: "GastoRecurrente",
  singular: "gasto recurrente",
  plural: "Gastos recurrentes",
  ruta: "/egresos/recurrentes",
  campos: {
    concepto: { tipo: "texto", etiqueta: "Concepto" },
    categoria: {
      tipo: "opcion",
      etiqueta: "Categoría",
      opciones: CATEGORIAS_DE_GASTO,
    },
    proveedorId: {
      tipo: "relacion",
      etiqueta: "Proveedor",
      entidad: "Proveedor",
      mostrar: "razonSocial",
    },
    centroCostoId: {
      tipo: "relacion",
      etiqueta: "Centro de costo",
      entidad: "CentroCosto",
      mostrar: "nombre",
      obligatoria: true,
      soloSi: "activo",
    },
    servicioId: { tipo: "servicio", etiqueta: "Servicio" },
    importe: { tipo: "importe", etiqueta: "Importe" },
    importeEstimado: {
      tipo: "siNo",
      etiqueta:
        "Importe estimado (cambia cada período: se corrige con la factura)",
    },
    frecuencia: {
      tipo: "opcion",
      etiqueta: "Frecuencia",
      opciones: FRECUENCIAS.map(({ valor, etiqueta }) => ({ valor, etiqueta })),
    },
    diaDeVencimiento: {
      tipo: "numero",
      etiqueta: "Día de vencimiento (1 a 31)",
      decimales: 0,
    },
    desde: { tipo: "fecha", etiqueta: "Desde" },
    hasta: { tipo: "fecha", etiqueta: "Hasta", opcional: true },
    activo: { tipo: "siNo", etiqueta: "Activo", marcadaAlCrear: true },
    observaciones: { tipo: "textoLargo", etiqueta: "Observaciones" },
  },
  validacion: z
    .object({
      concepto: obligatorio("el concepto", 160),
      categoria: z.string(),
      proveedorId: z.string().nullable(),
      centroCostoId: z.string("Elegí un centro de costo."),
      servicioId: z.string().nullable(),
      importe: z.object({
        centavos: z
          .bigint()
          .positive("El importe tiene que ser mayor que cero."),
        moneda: z.enum(MONEDAS),
      }),
      importeEstimado: z.boolean(),
      frecuencia: z.string(),
      diaDeVencimiento: z.number(DIA).int(DIA).min(1, DIA).max(31, DIA),
      desde: z.string(),
      hasta: z.string().nullable(),
      activo: z.boolean(),
      observaciones: opcional(1000),
    })
    .superRefine((gasto, contexto) => {
      if (gasto.hasta !== null && gasto.hasta < gasto.desde) {
        contexto.addIssue({
          code: "custom",
          path: ["hasta"],
          message: "«Hasta» no puede ser anterior a «Desde».",
        });
      }
    }),
  unicos: [],
  busqueda: ["concepto"],
  orden: ["categoria", "concepto", "importe"],
  rolesQueEscriben: ["administrador", "operador"],
  rechazosAlGuardar: (repos, _actual, nuevos) =>
    rechazosPorServicio(repos, nuevos),
  listado: [
    "concepto",
    "categoria",
    "proveedorId",
    "importe",
    "frecuencia",
    {
      etiqueta: "Próximo vencimiento",
      de: (gasto, hoy) => {
        if (!gasto.activo) {
          return "Pausado";
        }
        const dia = `${hoy.anio}-${String(hoy.mes).padStart(2, "0")}-${String(hoy.dia).padStart(2, "0")}`;
        const vence = proximoVencimiento(gasto, dia);
        return vence === null
          ? "Terminó"
          : vence.split("-").reverse().join("/");
      },
    },
    "activo",
  ],
};
