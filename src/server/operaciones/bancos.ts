import { z } from "zod";
import { camposDe } from "../../casos-uso/abm/definicion.ts";
import { EGRESOS } from "../../casos-uso/abm/egresos.ts";
import { esMes } from "../../dominio/compartido/periodo.ts";
import { leerCashFlow } from "../bancos/cash-flow.ts";
import { DIA_BANCARIO, exigirRegistro, ID_BANCARIO } from "../bancos/comun.ts";
import {
  anularEntreSi,
  conciliarGrupo,
  conciliarPropuestas,
  decidirLinea,
  desconciliar,
} from "../bancos/conciliaciones.ts";
import {
  ESQUEMA_MAPEO,
  importarExtracto,
  vistaPrevia,
} from "../bancos/extractos.ts";
import { crearGasto, precargarGasto } from "../bancos/gastos.ts";
import {
  crearGastosDelMes,
  verGastosDelMes,
} from "../bancos/gastos-del-mes.ts";
import {
  conciliacionDeCuenta,
  libroDeCuenta,
  saldosHoy,
} from "../bancos/lecturas.ts";
import {
  anularMovimiento,
  ENTRADA_MOVIMIENTO,
  guardarSaldoInicial,
  registrarMovimiento,
} from "../bancos/movimientos.ts";
import { periodoDePantalla } from "../periodo.ts";
import {
  exigirAdministrador,
  jsonPlano,
  PARAMETROS_DE_PERIODO,
  rechazoDeMensaje,
} from "./ayudas.ts";
import { entradaDeCampos, escritoDeCampos } from "./campos.ts";
import { definirOperacion, type Operacion } from "./operacion.ts";

const cuenta = { cuentaId: ID_BANCARIO };
const mesDeGastos = {
  ...cuenta,
  mes: z.string().refine(esMes, "Elegí un mes válido."),
};
const registro = z.string().refine((v) => {
  const [tipo, id, ...resto] = v.split(":");
  return (
    resto.length === 0 &&
    ["pago", "cobro", "movimiento"].includes(tipo ?? "") &&
    ID_BANCARIO.safeParse(id).success
  );
}, "Elegí un registro de la cuenta.");
const propuesta = z
  .object({ lineaId: ID_BANCARIO, registroId: registro })
  .strict();

export const verSaldos = definirOperacion({
  nombre: "bancos.ver_saldos",
  descripcion:
    "Devuelve el saldo de hoy de las cuentas indicadas. Si no hay saldo inicial a esa fecha, el saldo es nulo.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object({ cuentas: z.array(ID_BANCARIO).max(250) }).strict(),
  async ejecutar(_llamador, { cuentas }) {
    return jsonPlano(await saldosHoy(cuentas));
  },
});

export const verLibro = definirOperacion({
  nombre: "bancos.ver_libro",
  descripcion:
    "Muestra el libro de una cuenta con entradas, salidas y saldo corrido para el período elegido.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object({ ...cuenta, ...PARAMETROS_DE_PERIODO }).strict(),
  async ejecutar(_llamador, { cuentaId, ...parametros }) {
    return jsonPlano(
      await libroDeCuenta(
        cuentaId,
        periodoDePantalla(parametros, "este-mes").rango,
      ),
    );
  },
});

export const verConciliacion = definirOperacion({
  nombre: "bancos.ver_conciliacion",
  descripcion:
    "Muestra líneas del extracto, registros sin conciliar, propuestas y grupos de una cuenta.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object(cuenta).strict(),
  async ejecutar(_llamador, { cuentaId }) {
    return jsonPlano(await conciliacionDeCuenta(cuentaId));
  },
});

export const verCashFlow = definirOperacion({
  nombre: "bancos.ver_cash_flow",
  descripcion:
    "Muestra saldos y flujos del período por cuenta y moneda, con detalle por cliente, centro de costo y clase de movimiento.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object(PARAMETROS_DE_PERIODO).strict(),
  async ejecutar(_llamador, parametros) {
    return jsonPlano(
      await leerCashFlow(periodoDePantalla(parametros, "este-mes").rango),
    );
  },
});

export const fijarSaldoInicial = definirOperacion({
  nombre: "bancos.fijar_saldo_inicial",
  descripcion:
    "Fija el saldo del libro de una cuenta al cierre de una fecha. Solo para administradores. El importe es texto con coma decimal y puede ser negativo.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({ ...cuenta, fecha: DIA_BANCARIO, importe: z.string().max(32) })
    .strict(),
  async ejecutar(llamador, { cuentaId, fecha, importe }) {
    exigirAdministrador(llamador);
    return guardarSaldoInicial(llamador.actor, cuentaId, fecha, importe);
  },
});

export const crearMovimiento = definirOperacion({
  nombre: "bancos.registrar_movimiento",
  descripcion:
    "Registra una transferencia, aporte, retiro, interés o ajuste en una cuenta. Las transferencias llevan la otra cuenta y su fecha y, entre monedas distintas, su importe. Los ajustes requieren motivo y administrador. Con una línea pendiente indicada, concilia también el movimiento.",
  tipo: "escritura",
  usaIa: false,
  entrada: ENTRADA_MOVIMIENTO,
  async ejecutar(llamador, entrada) {
    exigirRegistro(llamador);
    return registrarMovimiento(llamador, entrada);
  },
});

export const darDeBajaMovimiento = definirOperacion({
  nombre: "bancos.anular_movimiento",
  descripcion:
    "Anula un movimiento de la cuenta y deshace sus conciliaciones. Pedí confirmación antes.",
  tipo: "destructiva",
  usaIa: false,
  entrada: z.object({ ...cuenta, id: ID_BANCARIO }).strict(),
  async ejecutar(llamador, { cuentaId, id }) {
    exigirRegistro(llamador);
    return anularMovimiento(llamador, cuentaId, id);
  },
});

export const previsualizarExtracto = definirOperacion({
  nombre: "bancos.previsualizar_extracto",
  descripcion:
    "Devuelve el mapeo de columnas y una vista previa de diez filas de un extracto CSV o XLSX de la cuenta.",
  tipo: "lectura",
  usaIa: false,
  adjunto: "obligatorio",
  entrada: z.object({ ...cuenta, mapeo: ESQUEMA_MAPEO.optional() }).strict(),
  async ejecutar(llamador, { cuentaId, mapeo }, archivo) {
    exigirRegistro(llamador);
    if (archivo === null) throw rechazoDeMensaje("Elegí el extracto.");
    return vistaPrevia(cuentaId, archivo, mapeo);
  },
});

export const guardarExtracto = definirOperacion({
  nombre: "bancos.importar_extracto",
  descripcion:
    "Importa un extracto CSV o XLSX con el mapeo elegido. Marca las posibles repetidas para revisión. Indicá si el extracto cubre todo su período.",
  tipo: "escritura",
  usaIa: false,
  adjunto: "obligatorio",
  entrada: z
    .object({ ...cuenta, mapeo: ESQUEMA_MAPEO, completo: z.boolean() })
    .strict(),
  async ejecutar(llamador, { cuentaId, mapeo, completo }, archivo) {
    exigirRegistro(llamador);
    if (archivo === null) throw rechazoDeMensaje("Elegí el extracto.");
    return importarExtracto(llamador.actor, cuentaId, archivo, mapeo, completo);
  },
});

export const confirmarGrupo = definirOperacion({
  nombre: "bancos.conciliar_grupo",
  descripcion:
    "Concilia las líneas y los registros seleccionados de una cuenta si ambas sumas coinciden exactamente.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      ...cuenta,
      lineas: z.array(ID_BANCARIO).min(1).max(100),
      registros: z.array(registro).min(1).max(100),
    })
    .strict(),
  async ejecutar(llamador, { cuentaId, lineas, registros }) {
    exigirRegistro(llamador);
    return conciliarGrupo(llamador.actor, cuentaId, lineas, registros);
  },
});

export const anularLineasEntreSi = definirOperacion({
  nombre: "bancos.anular_entre_si",
  descripcion:
    "Concilia entre sí dos o más líneas pendientes de una cuenta bancaria que suman cero.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      cuentaId: ID_BANCARIO,
      idsLineas: z.array(ID_BANCARIO).min(2).max(500),
    })
    .strict(),
  async ejecutar(llamador, { cuentaId, idsLineas }) {
    exigirRegistro(llamador);
    return anularEntreSi(llamador.actor, cuentaId, idsLineas);
  },
});

export const confirmarPropuestas = definirOperacion({
  nombre: "bancos.conciliar_propuestas",
  descripcion:
    "Confirma en conjunto las propuestas automáticas seleccionadas. Si alguna dejó de ser única, volvés a revisar todas.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({ ...cuenta, propuestas: z.array(propuesta).min(1).max(500) })
    .strict(),
  async ejecutar(llamador, { cuentaId, propuestas }) {
    exigirRegistro(llamador);
    return conciliarPropuestas(llamador.actor, cuentaId, propuestas);
  },
});

export const deshacerGrupo = definirOperacion({
  nombre: "bancos.desconciliar_grupo",
  descripcion:
    "Deshace una conciliación y devuelve sus líneas a pendiente sin tocar la plata.",
  tipo: "destructiva",
  usaIa: false,
  entrada: z.object({ ...cuenta, id: ID_BANCARIO }).strict(),
  async ejecutar(llamador, { cuentaId, id }) {
    exigirRegistro(llamador);
    return desconciliar(llamador.actor, cuentaId, id);
  },
});

export const resolverLinea = definirOperacion({
  nombre: "bancos.resolver_linea",
  descripcion:
    "Confirma que una posible repetida es otra línea, la descarta, o ignora una línea pendiente con motivo.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      ...cuenta,
      id: ID_BANCARIO,
      decision: z.enum(["otra", "descartar", "ignorar"]),
      motivo: z.string().max(250).optional(),
    })
    .strict(),
  async ejecutar(llamador, { cuentaId, id, decision, motivo }) {
    exigirRegistro(llamador);
    return decidirLinea(llamador.actor, cuentaId, id, decision, motivo ?? "");
  },
});

export const prepararGastoBancario = definirOperacion({
  nombre: "bancos.preparar_gasto",
  descripcion:
    "Devuelve los campos del alta de egreso que corresponden a un débito pendiente del extracto.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object({ ...cuenta, lineaId: ID_BANCARIO }).strict(),
  async ejecutar(llamador, { cuentaId, lineaId }) {
    exigirRegistro(llamador);
    return precargarGasto(cuentaId, lineaId);
  },
});

export const crearGastoBancario = definirOperacion({
  nombre: "bancos.crear_gasto",
  descripcion:
    "Da de alta un egreso con el formulario habitual, registra el pago de la línea de débito en su cuenta y los concilia en un único paso.",
  tipo: "escritura",
  usaIa: false,
  adjunto: "opcional",
  entrada: entradaDeCampos(camposDe(EGRESOS)).extend({
    ...cuenta,
    lineaId: ID_BANCARIO,
    importe: z.string().max(32).optional(),
  }),
  async ejecutar(llamador, { cuentaId, lineaId, ...campos }, archivo) {
    exigirRegistro(llamador);
    return crearGasto(
      llamador.actor,
      ID_BANCARIO.parse(cuentaId),
      ID_BANCARIO.parse(lineaId),
      escritoDeCampos(camposDe(EGRESOS), campos),
      archivo,
    );
  },
});

export const verGastosBancariosDelMes = definirOperacion({
  nombre: "bancos.ver_gastos_bancarios_del_mes",
  descripcion:
    "Propone el resumen y los impuestos bancarios a partir de los débitos pendientes del mes.",
  tipo: "lectura",
  usaIa: false,
  entrada: z.object(mesDeGastos).strict(),
  async ejecutar(llamador, { cuentaId, mes }) {
    exigirRegistro(llamador);
    return jsonPlano(await verGastosDelMes(cuentaId, mes));
  },
});

export const crearGastosBancariosDelMes = definirOperacion({
  nombre: "bancos.crear_gastos_bancarios_del_mes",
  descripcion:
    "Crea los egresos de gastos bancarios del mes, los paga por día y concilia los débitos correspondientes.",
  tipo: "escritura",
  usaIa: false,
  entrada: z
    .object({
      ...mesDeGastos,
      centroCostoId: ID_BANCARIO,
      proveedorId: ID_BANCARIO.optional(),
    })
    .strict(),
  async ejecutar(llamador, entrada) {
    exigirRegistro(llamador);
    return crearGastosDelMes(llamador.actor, entrada);
  },
});

export const OPERACIONES_DE_BANCOS: readonly Operacion[] = [
  verSaldos,
  verLibro,
  verConciliacion,
  verCashFlow,
  fijarSaldoInicial,
  crearMovimiento,
  darDeBajaMovimiento,
  previsualizarExtracto,
  guardarExtracto,
  confirmarGrupo,
  anularLineasEntreSi,
  confirmarPropuestas,
  deshacerGrupo,
  resolverLinea,
  prepararGastoBancario,
  crearGastoBancario,
];
