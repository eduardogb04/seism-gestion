/**
 * Los jobs del worker (F0-25). Cada uno es un nombre, una expresión cron
 * (sintaxis de `croner`: cinco campos, o seis con segundos) y qué hacer. El
 * planificador corre cada uno a través de `registrarCorrida`, así que todos
 * quedan en `corridas_worker` sin hacer nada aparte.
 *
 * Cómo se agrega un job: AGENTS.md, *Cómo se agrega... un job al worker*.
 */

export type Job = {
  /** El nombre con que queda en `corridas_worker` y en el panel de salud. */
  readonly nombre: string;
  /** Cuándo corre, en sintaxis cron. */
  readonly cron: string;
  /** La zona horaria del cron (por defecto la del proceso). */
  readonly zona?: string;
  readonly ejecutar: () => Promise<void>;
};

/**
 * El latido del worker: cada 5 minutos, no hace nada más que registrarse. Si
 * su última corrida es vieja, el worker está caído (lo mira el panel de
 * salud, F0-26).
 */
export const latido: Job = {
  nombre: "latido",
  cron: "*/5 * * * *",
  ejecutar: () => Promise.resolve(),
};

/**
 * Una vez por día (4:15) borra los reportes descartados hace más de 45 días y
 * sus capturas (R16). Arma sus piezas al correr: el panel de salud importa
 * esta lista y no tiene que arrastrar la base ni el almacén.
 */
export const borrarReportesDescartados: Job = {
  nombre: "borrar-reportes-descartados",
  cron: "15 4 * * *",
  ejecutar: async () => {
    const { borrarReportesDescartadosAhora } = await import(
      "../infraestructura/arranque/borrar-reportes.ts"
    );
    await borrarReportesDescartadosAhora();
  },
};

/**
 * Cada 15 minutos marca vencidas las subidas en dos pasos que vencieron hace
 * más de 1 h y borra sus archivos del almacén temporal (O4).
 */
export const limpiarSubidasVencidas: Job = {
  nombre: "limpiar-subidas-vencidas",
  cron: "*/15 * * * *",
  ejecutar: async () => {
    const { limpiarSubidasAhora } = await import(
      "../infraestructura/arranque/limpiar-subidas.ts"
    );
    await limpiarSubidasAhora();
  },
};

/**
 * Todos los días a las 8:00 (hora de Argentina) manda el resumen diario por mail
 * a quien lo tiene activado y tiene algo en su campana (M1). Apagado hasta que
 * el administrador prende el interruptor en Configuración → Avisos por mail.
 */
export const resumenDiarioPorMail: Job = {
  nombre: "resumen-diario-por-mail",
  cron: "0 8 * * *",
  zona: "America/Argentina/Buenos_Aires",
  ejecutar: async () => {
    const { correrResumenDiarioAhora } = await import(
      "../infraestructura/arranque/correo-resumen.ts"
    );
    await correrResumenDiarioAhora();
  },
};

/** El primer día del mes genera los vencimientos fiscales del período anterior. */
export const generarObligacionesFiscales: Job = {
  nombre: "generar-obligaciones-fiscales",
  cron: "0 4 1 * *",
  zona: "America/Argentina/Buenos_Aires",
  ejecutar: async () => {
    const { generarObligacionesDelMesAnterior } = await import(
      "../infraestructura/arranque/obligaciones-worker.ts"
    );
    await generarObligacionesDelMesAnterior();
  },
};

/** Los jobs que levanta `src/worker/index.ts`. */
export const JOBS: readonly Job[] = [
  latido,
  borrarReportesDescartados,
  limpiarSubidasVencidas,
  resumenDiarioPorMail,
  generarObligacionesFiscales,
];
