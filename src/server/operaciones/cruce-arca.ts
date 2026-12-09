import { z } from "zod";
import {
  cargarDesdeArca,
  confirmarPosible,
  leerCruce,
  marcarNoCorresponde,
  subirCruce,
} from "../impuestos/cruce-arca.ts";
import {
  ESQUEMA_DE_MES,
  exigirAdministrador,
  jsonPlano,
  rechazoDeMensaje,
} from "./ayudas.ts";
import { definirOperacion } from "./operacion.ts";

const entradaMes = z.object({ mes: ESQUEMA_DE_MES }).strict();

export const subirCruceArca = definirOperacion({
  nombre: "impuestos.subir_cruce_arca",
  descripcion:
    "Sube el Excel de Mis Comprobantes Recibidos y guarda un cruce para el mes.",
  tipo: "escritura",
  usaIa: false,
  adjunto: "obligatorio",
  entrada: entradaMes,
  async ejecutar(llamador, { mes }, archivo) {
    exigirAdministrador(llamador);
    if (!archivo) throw rechazoDeMensaje("Elegí el Excel de ARCA.");
    return { id: await subirCruce(llamador.actor, mes, archivo) };
  },
});

export const verCruceArca = definirOperacion({
  nombre: "impuestos.ver_cruce_arca",
  descripcion:
    "Devuelve el último cruce con ARCA del mes actualizado con los egresos vigentes.",
  tipo: "lectura",
  usaIa: false,
  entrada: entradaMes,
  async ejecutar(llamador, { mes }) {
    exigirAdministrador(llamador);
    return jsonPlano(await leerCruce(mes));
  },
});

export const cargarComprasArca = definirOperacion({
  nombre: "impuestos.cargar_desde_arca",
  descripcion:
    "Registra y paga en una cuenta en pesos los comprobantes seleccionados que están solo en ARCA.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      cruceId: z.uuid(),
      lineas: z.array(z.uuid()).min(1).max(500),
      cuentaId: z.uuid(),
    })
    .strict(),
  async ejecutar(llamador, { cruceId, lineas, cuentaId }) {
    exigirAdministrador(llamador);
    return cargarDesdeArca(llamador.actor, cruceId, lineas, cuentaId);
  },
});

export const descartarLineaArca = definirOperacion({
  nombre: "impuestos.marcar_no_corresponde",
  descripcion:
    "Marca un comprobante de ARCA como No corresponde para cruces actuales y futuros.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({ lineaId: z.uuid() }).strict(),
  async ejecutar(llamador, { lineaId }) {
    exigirAdministrador(llamador);
    return marcarNoCorresponde(llamador.actor, lineaId);
  },
});

export const confirmarCoincidenciaArca = definirOperacion({
  nombre: "impuestos.confirmar_posible_coincidencia",
  descripcion:
    "Copia los datos fiscales de ARCA a un egreso candidato sin número fiscal.",
  tipo: "escritura",
  usaIa: false,
  entrada: z.object({ lineaId: z.uuid(), egresoId: z.uuid() }).strict(),
  async ejecutar(llamador, { lineaId, egresoId }) {
    exigirAdministrador(llamador);
    return confirmarPosible(llamador.actor, lineaId, egresoId);
  },
});

export const OPERACIONES_DE_CRUCE_ARCA = [
  subirCruceArca,
  verCruceArca,
  cargarComprasArca,
  descartarLineaArca,
  confirmarCoincidenciaArca,
];
