/**
 * Lo de los reportes (R16) que ven las pantallas: tipos, estados y sus
 * etiquetas. Las reglas viven en `dominio/reportes`; la app llega a ellas por
 * acá (regla `app-worker-dominio-solo-tipos`).
 */

export {
  ESTADOS,
  type EstadoDeReporte,
  ETIQUETA_DE_ESTADO,
  ETIQUETA_DE_TIPO,
  ETIQUETA_DE_URGENCIA,
  esEstado,
  esTipo,
  TIPOS,
  type TipoDeReporte,
} from "../../dominio/reportes/reportes.ts";
