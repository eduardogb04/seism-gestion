/**
 * Personal (R13): el padrón de quienes cobran sueldo. Solo lo ven y lo
 * escriben administradores (la página lo exige). Sin vínculo con los usuarios
 * del sistema ni con los recursos «persona» de los servicios.
 */

import { z } from "zod";
import {
  formatearCuit,
  normalizarCuit,
} from "../../dominio/compartido/cuit.ts";
import {
  MODALIDADES,
  VALORES_DE_MODALIDAD,
} from "../../dominio/sueldos/modalidades.ts";
import type { DefinicionAbm } from "./definicion.ts";
import { obligatorio, opcional } from "./validaciones.ts";

export const PERSONAL: DefinicionAbm<"Personal"> = {
  entidad: "Personal",
  singular: "persona",
  plural: "Personal",
  ruta: "/sueldos/personal",
  campos: {
    nombre: { tipo: "texto", etiqueta: "Nombre" },
    cuil: { tipo: "texto", etiqueta: "CUIL", opcional: true },
    puesto: { tipo: "texto", etiqueta: "Puesto", opcional: true },
    fechaIngreso: {
      tipo: "fecha",
      etiqueta: "Fecha de ingreso",
      opcional: true,
    },
    modalidad: {
      tipo: "opcion",
      etiqueta: "Modalidad",
      opciones: MODALIDADES.map(({ valor, etiqueta }) => ({ valor, etiqueta })),
    },
    activo: { tipo: "siNo", etiqueta: "Activo", marcadaAlCrear: true },
    observaciones: { tipo: "textoLargo", etiqueta: "Observaciones" },
  },
  validacion: z.object({
    nombre: obligatorio("el nombre", 120),
    cuil: z
      .string()
      .nullable()
      .transform((texto, contexto) => {
        if (texto === null) {
          return null;
        }
        const cuil = normalizarCuit(texto);
        if (cuil === null) {
          contexto.issues.push({
            code: "custom",
            input: texto,
            message:
              "El CUIL no es válido: son 11 dígitos y el último es un verificador.",
          });
          return z.NEVER;
        }
        return cuil;
      }),
    puesto: opcional(80),
    fechaIngreso: z.string().nullable(),
    modalidad: z.enum(VALORES_DE_MODALIDAD, "Elegí la modalidad."),
    activo: z.boolean(),
    observaciones: opcional(1000),
  }),
  unicos: ["cuil"],
  busqueda: ["nombre", "cuil", "puesto"],
  orden: ["nombre", "puesto"],
  rolesQueEscriben: ["administrador"],
  listado: ["nombre", "puesto", "modalidad", "activo"],
  formato: { cuil: formatearCuit },
  normalizarBusqueda: { cuil: (buscado) => buscado.replace(/\D/g, "") },
};
