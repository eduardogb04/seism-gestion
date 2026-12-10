/**
 * El punto de armado de la app (ADR 0004; desde F0-31): el único lugar fuera
 * de `src/adaptadores` que los importa. Conecta cada puerto con su adaptador
 * y arma los casos de uso que usa `src/app`. Los de usuarios reciben los de
 * sesión (F0-32): al revocar o cambiar un rol, invalidan su caché. El panel
 * de salud (`salud`, F0-26) llama a `listarSalud` con sus puertos ya armados.
 *
 * Se arma **una vez por proceso**, la primera vez que un pedido lo necesita
 * (no al importar: `next build` carga los módulos sin entorno). Queda en
 * `globalThis` para que la recarga en caliente de `next dev` no abra un
 * cliente de Postgres por cada cambio, y para que la caché de sesiones sea
 * una sola.
 *
 * El entorno ya se validó al arrancar (`src/instrumentation.ts`); acá se
 * vuelve a validar para tenerlo tipado.
 */

import { crearGeneradorIdCrypto } from "../../adaptadores/memoria/generador-id.ts";
import { crearClientePrisma } from "../../adaptadores/prisma/cliente.ts";
import { crearLectorConfiguracion } from "../../adaptadores/prisma/configuracion.ts";
import type { Prisma } from "../../adaptadores/prisma/generado/client.ts";
import {
  auditoriaDeAlta,
  auditoriaDeCambio,
  generarVencimientosFiscales,
  leerVencimientosFiscales,
} from "../../adaptadores/prisma/obligaciones.ts";
import {
  crearTransaccionalPrisma,
  repositoriosPrisma,
} from "../../adaptadores/prisma/transaccion.ts";
import { crearRelojSistema } from "../../adaptadores/reloj/sistema.ts";
import { type CasosUsoAbm, crearCasosUsoAbm } from "../../casos-uso/abm/abm.ts";
import {
  type CasosUsoClientesDeGrupo,
  crearCasosUsoClientesDeGrupo,
} from "../../casos-uso/abm/clientes-de-grupo.ts";
import {
  type CasosUsoCalendario,
  crearCasosUsoCalendario,
} from "../../casos-uso/calendario/calendario.ts";
import {
  type CasosUsoRecordatorios,
  crearCasosUsoRecordatorios,
} from "../../casos-uso/calendario/recordatorios.ts";
import {
  type CasosUsoInspecciones,
  crearCasosUsoInspecciones,
} from "../../casos-uso/camiones/inspecciones.ts";
import {
  type CasosUsoDocumentos,
  crearCasosUsoDocumentos,
  type DependenciasDeAdjuntos,
} from "../../casos-uso/documentos/documentos.ts";
import {
  type CasosUsoDetalleFiscal,
  crearCasosUsoDetalleFiscal,
} from "../../casos-uso/egresos/detalle-fiscal.ts";
import {
  type CasosUsoPagos,
  crearCasosUsoPagos,
} from "../../casos-uso/egresos/pagos.ts";
import type { Salud } from "../../casos-uso/salud/listar-salud.ts";
import {
  type CasosUsoAjustes,
  crearCasosUsoAjustes,
} from "../../casos-uso/servicios/ajustes.ts";
import {
  type CasosUsoAjustesDeFacturacion,
  crearCasosUsoAjustesDeFacturacion,
} from "../../casos-uso/servicios/ajustes-facturacion.ts";
import {
  type CasosUsoCamionesDelServicio,
  crearCasosUsoCamionesDelServicio,
} from "../../casos-uso/servicios/camiones-del-servicio.ts";
import {
  type CasosUsoCobros,
  crearCasosUsoCobros,
} from "../../casos-uso/servicios/cobros.ts";
import {
  type CasosUsoCotizaciones,
  crearCasosUsoCotizaciones,
} from "../../casos-uso/servicios/cotizaciones.ts";
import {
  type CasosUsoDocumentosDeAlcance,
  crearCasosUsoDocumentosDeAlcance,
} from "../../casos-uso/servicios/documentos-de-alcance.ts";
import {
  type CasosUsoEgresosDeServicio,
  crearCasosUsoEgresosDeServicio,
} from "../../casos-uso/servicios/egresos.ts";
import {
  type CasosUsoFacturacion,
  crearCasosUsoFacturacion,
} from "../../casos-uso/servicios/facturacion.ts";
import {
  type CasosUsoFacturas,
  crearCasosUsoFacturas,
} from "../../casos-uso/servicios/facturas.ts";
import {
  type CasosUsoOrdenesDeCompra,
  crearCasosUsoOrdenesDeCompra,
} from "../../casos-uso/servicios/ordenes-de-compra.ts";
import {
  type CasosUsoPlanificacion,
  crearCasosUsoPlanificacion,
} from "../../casos-uso/servicios/planificacion.ts";
import {
  type CasosUsoServicios,
  crearCasosUsoServicios,
} from "../../casos-uso/servicios/servicios.ts";
import {
  type CasosUsoSucesos,
  crearCasosUsoSucesos,
} from "../../casos-uso/servicios/sucesos.ts";
import {
  type CasosUsoVencimientos,
  crearCasosUsoVencimientos,
} from "../../casos-uso/servicios/vencimientos.ts";
import {
  type CasosUsoSesion,
  crearCasosUsoSesion,
} from "../../casos-uso/sesion/sesion.ts";
import {
  type CasosUsoTablero,
  crearCasosUsoTablero,
} from "../../casos-uso/tablero/tablero.ts";
import {
  type CasosUsoUsuarios,
  crearCasosUsoUsuarios,
} from "../../casos-uso/usuarios/usuarios.ts";
import { catalogo } from "../../dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../../dominio/compartido/errores/error-sistema.ts";
import {
  crearImporte,
  formatearImporte,
} from "../../dominio/compartido/importe.ts";
import { formatearISO } from "../../dominio/compartido/reloj.ts";
import { enlaceDeVencimiento } from "../../dominio/impuestos/obligaciones.ts";
import type { AlmacenDocumentos } from "../../puertos/almacen-documentos.ts";
import type { EstadoLogin, Identidad } from "../../puertos/identidad.ts";
import type { RepositoriosEnTransaccion } from "../../puertos/repositorios/transaccion.ts";
import { type Entorno, validarEntorno } from "../entorno.ts";
import { crearAlmacenDocumentos, nuevaClaveDocumento } from "./almacen.ts";
import { type ArmadoIa, armarIa } from "./ia.ts";
import {
  elegirIdentidad,
  generarEstadoLogin,
  type Pruebas,
} from "./identidad.ts";
import { armarSalud } from "./salud.ts";

export { auditoriaDeAlta, auditoriaDeCambio, generarVencimientosFiscales };

type PiezasDeEscritura = {
  readonly db: Prisma.TransactionClient;
  readonly repos: RepositoriosEnTransaccion;
  readonly adjuntos: DependenciasDeAdjuntos;
  readonly abm: CasosUsoAbm;
};

export type Armado = {
  conRepositorios<T>(
    trabajo: (piezas: PiezasDeEscritura) => Promise<T>,
  ): Promise<T>;
  /** Prisma directo, para los módulos del rediseño (`src/server/`). */
  readonly prisma: ReturnType<typeof crearClientePrisma>;
  /** El almacén de archivos (capturas de los reportes, R16). */
  readonly almacen: AlmacenDocumentos;
  readonly appEntorno: Entorno["APP_ENTORNO"];
  readonly identidad: Identidad;
  /** La identidad falsa (su lista de emails); `null` con Google. */
  readonly pruebas: Pruebas | null;
  readonly sesion: CasosUsoSesion;
  readonly usuarios: CasosUsoUsuarios;
  /** Los casos de uso del molde de ABM (F1-03): sirven a todos los catálogos. */
  readonly abm: CasosUsoAbm;
  readonly abmYPagosEn: (tx: Parameters<typeof repositoriosPrisma>[0]) => {
    readonly abm: CasosUsoAbm;
    readonly pagos: CasosUsoPagos;
  };
  /** Los clientes de un grupo vistos desde el grupo (F3-09). */
  readonly clientesDeGrupo: CasosUsoClientesDeGrupo;
  /** Los pagos de egresos y *Por pagar* (F2-09). */
  readonly pagos: CasosUsoPagos;
  /** El detalle fiscal de los egresos: tipo de comprobante y desglose (B1). */
  readonly detalleFiscal: CasosUsoDetalleFiscal;
  readonly servicios: CasosUsoServicios;
  readonly egresosDeServicio: CasosUsoEgresosDeServicio;
  readonly cotizaciones: CasosUsoCotizaciones;
  readonly documentosDeAlcance: CasosUsoDocumentosDeAlcance;
  /** Las órdenes de compra y las facturas de un servicio (F2-06). */
  readonly ordenesDeCompra: CasosUsoOrdenesDeCompra;
  readonly facturas: CasosUsoFacturas;
  /** Las notas de crédito y de débito y la factura adicional (F6-03). */
  readonly ajustes: CasosUsoAjustes;
  /** Los recargos y descuentos propuestos y su validación (R5). */
  readonly ajustesDeFacturacion: CasosUsoAjustesDeFacturacion;
  /** Los cobros de las facturas, el avance y *Por cobrar* (F2-07). */
  readonly cobros: CasosUsoCobros;
  readonly cobrosEn: (
    tx: Parameters<typeof repositoriosPrisma>[0],
  ) => CasosUsoCobros;
  /** El registro de sucesos de un servicio (F3-01). */
  readonly sucesos: CasosUsoSucesos;
  /** La modalidad de facturación, la cuota mensual y lo devengado (F3-03). */
  readonly facturacion: CasosUsoFacturacion;
  /** El responsable, la fecha estimada, los hitos y los recursos de un servicio (F3-02). */
  readonly planificacion: CasosUsoPlanificacion;
  /** Los camiones del cliente de un servicio y qué inspecciones se les hacen (R11). */
  readonly camionesDelServicio: CasosUsoCamionesDelServicio;
  /** Las inspecciones de un camión y sus relojes (R11). */
  readonly inspecciones: CasosUsoInspecciones;
  /** Los vencimientos de un servicio terminado (F4-02). */
  readonly vencimientos: CasosUsoVencimientos;
  /** Lo que vence o empieza en un mes (F4-04). */
  readonly calendario: CasosUsoCalendario;
  /** Los recordatorios y reuniones propios del calendario (R15). */
  readonly recordatorios: CasosUsoRecordatorios;
  /** El tablero de inicio y los listados a los que lleva (F2-10). */
  readonly tablero: CasosUsoTablero;
  /** Bajar un documento adjunto, de cualquier registro (F2-05). */
  readonly documentos: CasosUsoDocumentos;
  /** La puerta única a la IA (A1): `interpretar` con tope, registro y validación. */
  readonly ia: ArmadoIa;
  /** El panel de salud (`/salud`): `listarSalud` con sus puertos armados. */
  readonly salud: () => Promise<Salud>;
  generarEstadoLogin(): EstadoLogin;
};

const global = globalThis as typeof globalThis & {
  armadoSeism?: Armado;
};

function armar(): Armado {
  const resultado = validarEntorno(process.env);
  if (!resultado.ok) {
    throw nuevoError(catalogo.INF_0001, {
      motivo: "el entorno no es válido al armar la app",
    });
  }
  const { entorno } = resultado;
  const reloj = crearRelojSistema();
  const prisma = crearClientePrisma(entorno.DATABASE_URL);
  const { identidad, pruebas } = elegirIdentidad(entorno, reloj);
  const transaccional = crearTransaccionalPrisma(prisma);
  const sesion = crearCasosUsoSesion({ transaccional, reloj });
  const generadorId = crearGeneradorIdCrypto();
  const almacen = crearAlmacenDocumentos(entorno);
  const adjuntos = {
    almacen,
    nuevaClave: nuevaClaveDocumento,
    reloj,
    generadorId,
  };
  return {
    prisma,
    conRepositorios: (trabajo) =>
      prisma.$transaction(
        (db) => {
          const repos = repositoriosPrisma(db);
          const abm = crearCasosUsoAbm({
            transaccional: { ejecutar: (hacer) => hacer(repos) },
            reloj,
            generadorId,
            adjuntos,
          });
          return trabajo({ db, repos, adjuntos, abm });
        },
        { timeout: 60_000 },
      ),
    appEntorno: entorno.APP_ENTORNO,
    identidad,
    pruebas,
    sesion,
    usuarios: crearCasosUsoUsuarios({
      transaccional,
      reloj,
      generadorId,
      sesiones: sesion,
    }),
    abm: crearCasosUsoAbm({
      transaccional,
      reloj,
      generadorId,
      adjuntos: { almacen, nuevaClave: nuevaClaveDocumento },
    }),
    abmYPagosEn(tx) {
      const repos = repositoriosPrisma(tx);
      const enCurso: typeof transaccional = {
        ejecutar: (trabajo) => trabajo(repos),
      };
      return {
        abm: crearCasosUsoAbm({
          transaccional: enCurso,
          reloj,
          generadorId,
          adjuntos: { almacen, nuevaClave: nuevaClaveDocumento },
        }),
        pagos: crearCasosUsoPagos({
          transaccional: enCurso,
          reloj,
          generadorId,
        }),
      };
    },
    clientesDeGrupo: crearCasosUsoClientesDeGrupo({ transaccional, reloj }),
    pagos: crearCasosUsoPagos({ transaccional, reloj, generadorId }),
    detalleFiscal: crearCasosUsoDetalleFiscal({
      transaccional,
      reloj,
      generadorId,
      adjuntos: { almacen, nuevaClave: nuevaClaveDocumento },
    }),
    servicios: crearCasosUsoServicios({ transaccional, reloj, generadorId }),
    egresosDeServicio: crearCasosUsoEgresosDeServicio({ transaccional }),
    cotizaciones: crearCasosUsoCotizaciones({
      transaccional,
      reloj,
      generadorId,
      almacen,
      nuevaClave: nuevaClaveDocumento,
    }),
    documentosDeAlcance: crearCasosUsoDocumentosDeAlcance({
      transaccional,
      reloj,
      generadorId,
      almacen,
      nuevaClave: nuevaClaveDocumento,
    }),
    ordenesDeCompra: crearCasosUsoOrdenesDeCompra({
      transaccional,
      reloj,
      generadorId,
      almacen,
      nuevaClave: nuevaClaveDocumento,
    }),
    facturas: crearCasosUsoFacturas({
      transaccional,
      reloj,
      generadorId,
      almacen,
      nuevaClave: nuevaClaveDocumento,
    }),
    ajustesDeFacturacion: crearCasosUsoAjustesDeFacturacion({
      transaccional,
      reloj,
      generadorId,
      almacen,
      nuevaClave: nuevaClaveDocumento,
    }),
    ajustes: crearCasosUsoAjustes({
      transaccional,
      reloj,
      generadorId,
      almacen,
      nuevaClave: nuevaClaveDocumento,
    }),
    cobrosEn(tx) {
      const repos = repositoriosPrisma(tx);
      return crearCasosUsoCobros({
        transaccional: { ejecutar: (trabajo) => trabajo(repos) },
        reloj,
        generadorId,
        almacen,
        nuevaClave: nuevaClaveDocumento,
      });
    },
    cobros: crearCasosUsoCobros({
      transaccional,
      reloj,
      generadorId,
      almacen,
      nuevaClave: nuevaClaveDocumento,
    }),
    sucesos: crearCasosUsoSucesos({ transaccional, reloj, generadorId }),
    facturacion: crearCasosUsoFacturacion({
      transaccional,
      reloj,
      generadorId,
    }),
    planificacion: crearCasosUsoPlanificacion({
      transaccional,
      reloj,
      generadorId,
    }),
    camionesDelServicio: crearCasosUsoCamionesDelServicio({
      transaccional,
      reloj,
      generadorId,
    }),
    inspecciones: crearCasosUsoInspecciones({
      transaccional,
      reloj,
      generadorId,
      configuracion: crearLectorConfiguracion(prisma),
    }),
    vencimientos: crearCasosUsoVencimientos({
      transaccional,
      reloj,
      generadorId,
    }),
    calendario: crearCasosUsoCalendario({
      transaccional,
      reloj,
      configuracion: crearLectorConfiguracion(prisma),
      leerObligaciones: async (rango) => {
        const hoy = formatearISO(reloj.ahora()).slice(0, 10);
        return (await leerVencimientosFiscales(prisma, rango)).map((v) => {
          const fecha = v.fecha.toISOString().slice(0, 10);
          return {
            tipo: "obligacion",
            obligacionId: v.id,
            fecha,
            titulo: `${v.obligacion.nombre} · ${v.periodo}`,
            importe:
              v.importeCentavos !== null &&
              (v.importeMoneda === "ARS" || v.importeMoneda === "USD")
                ? formatearImporte(
                    crearImporte(v.importeCentavos, v.importeMoneda),
                  )
                : null,
            enlace: enlaceDeVencimiento(v.id, v.periodo),
            vencida: fecha < hoy,
            vencimiento: null,
            renovacion: null,
            soloAdministrador: true,
          };
        });
      },
    }),
    recordatorios: crearCasosUsoRecordatorios({
      transaccional,
      reloj,
      generadorId,
    }),
    tablero: crearCasosUsoTablero({ transaccional, reloj }),
    documentos: crearCasosUsoDocumentos({ transaccional, almacen }),
    ia: armarIa(entorno, prisma, reloj),
    salud: armarSalud(prisma, reloj),
    almacen,
    generarEstadoLogin,
  };
}

/** Las piezas de la app, armadas la primera vez que se piden. */
export function armado(): Armado {
  global.armadoSeism ??= armar();
  return global.armadoSeism;
}
