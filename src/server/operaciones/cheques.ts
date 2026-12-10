import { z } from "zod";
import { ESTADOS_CHEQUE } from "../../dominio/bancos/cheques.ts";
import {
  depositarCheques,
  listarCheques,
  marcarRechazado,
} from "../bancos/cheques.ts";
import { DIA_BANCARIO, exigirRegistro, ID_BANCARIO } from "../bancos/comun.ts";
import { jsonPlano } from "./ayudas.ts";
import { definirOperacion } from "./operacion.ts";

const listar = definirOperacion({
  nombre: "cheques.listar",
  descripcion:
    "Lista cheques recibidos o emitidos con su estado y totales por moneda. Permite filtrar por estados y por fecha de pago.",
  tipo: "lectura",
  usaIa: false,
  entrada: z
    .object({
      direccion: z.enum(["recibido", "emitido"]),
      estados: z.array(z.enum(ESTADOS_CHEQUE)).optional(),
      desde: DIA_BANCARIO.optional(),
      hasta: DIA_BANCARIO.optional(),
    })
    .strict(),
  async ejecutar(_llamador, datos) {
    return jsonPlano(await listarCheques(datos));
  },
});

export const depositar = definirOperacion({
  nombre: "cheques.depositar",
  descripcion:
    "Deposita cheques en cartera en una cuenta bancaria de la misma moneda. Indicá fecha de depósito y, opcionalmente, de acreditación.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      ids: z.array(ID_BANCARIO).min(1).max(500),
      cuentaBancoId: ID_BANCARIO,
      fecha: DIA_BANCARIO,
      fechaAcreditacion: DIA_BANCARIO.optional(),
    })
    .strict(),
  ejecutar(llamador, datos) {
    exigirRegistro(llamador);
    return depositarCheques(llamador.actor, datos);
  },
});

export const rechazar = definirOperacion({
  nombre: "cheques.marcar_rechazado",
  descripcion:
    "Marca rechazado un cheque recibido en cartera o depositado. Anula el depósito vigente y el cobro. Requiere fecha y motivo.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      id: ID_BANCARIO,
      fecha: DIA_BANCARIO,
      motivo: z.string().trim().min(1).max(500),
    })
    .strict(),
  ejecutar(llamador, datos) {
    exigirRegistro(llamador);
    return marcarRechazado(llamador.actor, datos);
  },
});

export const OPERACIONES_DE_CHEQUES = [listar, depositar, rechazar];
