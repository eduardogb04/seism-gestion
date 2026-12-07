/**
 * Proveedores (R9): el padrón de a quién se le paga, aparte de los clientes.
 * `clienteId` es el vínculo cruzado «también es cliente»: quien es las dos
 * cosas tiene su ficha de cliente y la de proveedor, enlazadas.
 */

import { z } from "zod";
import {
  formatearCuit,
  normalizarCuit,
} from "../../dominio/compartido/cuit.ts";
import { CONDICIONES_IVA } from "../../dominio/compartido/fiscal.ts";
import type { DefinicionAbm } from "./definicion.ts";
import { obligatorio, opcional } from "./validaciones.ts";

export const PROVEEDORES: DefinicionAbm<"Proveedor"> = {
  entidad: "Proveedor",
  singular: "proveedor",
  plural: "Proveedores",
  ruta: "/catalogo/proveedores",
  campos: {
    razonSocial: { tipo: "texto", etiqueta: "Razón social" },
    nombreCorto: { tipo: "texto", etiqueta: "Nombre corto", opcional: true },
    cuit: { tipo: "texto", etiqueta: "CUIT", opcional: true },
    rubro: { tipo: "texto", etiqueta: "Rubro", opcional: true },
    contacto: { tipo: "texto", etiqueta: "Contacto", opcional: true },
    email: { tipo: "texto", etiqueta: "Email", opcional: true },
    telefono: { tipo: "texto", etiqueta: "Teléfono", opcional: true },
    condicionIva: {
      tipo: "opcion",
      etiqueta: "Condición frente al IVA",
      opciones: CONDICIONES_IVA,
      opcional: true,
    },
    delExterior: {
      tipo: "siNo",
      etiqueta: "Proveedor del exterior (sin CUIT ni condición de IVA)",
    },
    clienteId: {
      tipo: "relacion",
      etiqueta: "También es cliente",
      entidad: "Cliente",
      mostrar: "razonSocial",
    },
    observaciones: { tipo: "textoLargo", etiqueta: "Observaciones" },
    paraRevisar: {
      tipo: "siNo",
      etiqueta:
        "Para revisar (lo creó el asistente; destildalo cuando lo revises)",
    },
  },
  validacion: z.object({
    razonSocial: obligatorio("la razón social", 120),
    nombreCorto: opcional(60),
    cuit: z
      .string()
      .nullable()
      .transform((texto, contexto) => {
        // Sin ningún dígito (vacío o la máscara «--» de la edición): no tiene CUIT.
        if (texto === null || !/\d/.test(texto)) {
          return null;
        }
        const cuit = normalizarCuit(texto);
        if (cuit === null) {
          contexto.issues.push({
            code: "custom",
            input: texto,
            message:
              "El CUIT no es válido: son 11 dígitos y el último es un verificador.",
          });
          return z.NEVER;
        }
        return cuit;
      }),
    rubro: opcional(80),
    contacto: opcional(80),
    email: z
      .string()
      .trim()
      .pipe(z.email("Escribí un email válido."))
      .nullable(),
    telefono: opcional(40),
    condicionIva: z.string().nullable(),
    delExterior: z.boolean(),
    clienteId: z.string().nullable(),
    observaciones: opcional(1000),
    paraRevisar: z.boolean(),
  }),
  unicos: ["razonSocial", "cuit", "clienteId"],
  busqueda: ["razonSocial", "nombreCorto", "cuit", "rubro"],
  orden: ["razonSocial", "rubro", "cuit"],
  rolesQueEscriben: ["administrador", "operador"],
  listado: [
    "razonSocial",
    "rubro",
    "cuit",
    "clienteId",
    {
      etiqueta: "Revisar",
      de: ({ paraRevisar }) => (paraRevisar ? "Para revisar" : ""),
    },
  ],
  // La marca la pone el asistente; en el alta a mano no se ofrece.
  soloEnEdicion: ["paraRevisar"],
  formato: { cuit: formatearCuit },
  normalizarBusqueda: { cuit: (buscado) => buscado.replace(/\D/g, "") },
};
