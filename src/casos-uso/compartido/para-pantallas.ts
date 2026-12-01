/**
 * Funciones y constantes puras del dominio que las pantallas usan para mostrar (formatos,
 * etiquetas, cálculos de lectura). La app no importa valores del dominio directo
 * (regla `app-worker-dominio-solo-tipos`): pasa por acá.
 */

export * from "../../dominio/calendario/recordatorios.ts";
export * from "../../dominio/camiones/relojes.ts";
export * from "../../dominio/compartido/cuit.ts";
export * from "../../dominio/compartido/fiscal.ts";
export * from "../../dominio/compartido/importe.ts";
export {
  diferenciaEnDias,
  formatearISO,
} from "../../dominio/compartido/reloj.ts";
export * from "../../dominio/egresos/desglose.ts";
export { nombreDelPeriodo } from "../../dominio/gastos-recurrentes/periodos.ts";
export * from "../../dominio/servicios/comprobante.ts";
export * from "../../dominio/servicios/comprobante-fiscal.ts";
export * from "../../dominio/servicios/estados.ts";
export * from "../../dominio/servicios/recurso-de-plantilla.ts";
export * from "../../dominio/servicios/retenciones.ts";
