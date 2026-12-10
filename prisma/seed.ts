/**
 * El mecanismo de semilla (F0-10): `npm run db:seed` lo corre después de
 * validar el entorno (`scripts/db-seed.ts`). Acá solo vive **el mecanismo**:
 * los casos reales de la empresa son Fase 1.
 *
 * Desde F0-30 también da de alta al **primer administrador** (el email de
 * `ADMIN_INICIAL_EMAIL`), si no existe: es el único usuario que no crea
 * otro administrador, y por eso no pasa por `darDeAlta` (que exige una
 * persona administradora) sino por este camino aparte, con el actor de
 * sistema `db-seed` (ADR 0024).
 *
 * Desde F1-03, los **datos de demostración**: tres grupos inventados (y, desde
 * F1-04, cuatro clientes; desde F1-05, cinco sitios; desde F1-06, cuatro camiones; desde F1-07, los cinco tipos de servicio; desde F2-01, los cinco centros de costo; desde F2-02, las cuatro cuentas; desde F2-03, seis egresos en pesos y en dólares; desde F2-09, tres pagos de esos egresos; desde F2-04, cuatro servicios en distintos estados (desde F3-03, cinco, uno mensual con su orden de compra, su cuota y un ajuste), por su repositorio; desde F2-05, dos cotizaciones de uno de ellos, con su PDF generado en el almacén; desde F2-06, una orden de compra y dos facturas de otro; desde F2-07, una factura en dólares y dos cobros; desde F2-08, el egreso de proyecto dice de qué servicio es y lleva su comprobante), por el repositorio del molde de ABM (ADR 0031), con
 * el actor `db-seed` y su auditoría. En el servidor (`appEntorno`) no van.
 *
 * Importa de `adaptadores` (el cliente de Prisma y los repositorios) y del
 * dominio; nada de entorno: la validación de entorno, el reloj del sistema y
 * el permiso para correr en el servidor viven en `scripts/db-seed.ts`, no
 * acá. Así `sembrar` se prueba sola, dos veces seguidas contra un Postgres
 * real, sin nada de eso en el medio (`tests/casos-uso/seed.test.ts` y
 * `tests/casos-uso/usuarios-semilla.test.ts`).
 *
 * **Las semillas de Fase 1 serán ficticias**: clientes, sitios, personas y
 * montos inventados que respeten la forma de los casos reales de la empresa,
 * sin nombrar ninguno. El repo es público (P14, AGENTS.md regla 1): ni un
 * dato real entra acá, ni ahora ni en Fase 1.
 */

import { crearGeneradorIdCrypto } from "../src/adaptadores/memoria/generador-id.ts";
import { repositorioAbmPrisma } from "../src/adaptadores/prisma/abm/tablas.ts";
import {
  actorAJson,
  aInstante,
} from "../src/adaptadores/prisma/conversiones.ts";
import { crearRepositorioDocumentosPrisma } from "../src/adaptadores/prisma/documentos.ts";
import type { PrismaClient } from "../src/adaptadores/prisma/generado/client.ts";
import { sembrarPadronDeObligaciones } from "../src/adaptadores/prisma/obligaciones.ts";
import { crearRepositorioPagosPrisma } from "../src/adaptadores/prisma/pagos.ts";
import { crearSecuenciasPrisma } from "../src/adaptadores/prisma/secuencias.ts";
import { crearRepositorioServiciosPrisma } from "../src/adaptadores/prisma/servicios.ts";
import { crearRepositorioUsuariosPrisma } from "../src/adaptadores/prisma/usuarios.ts";
import {
  type Actor,
  crearNombreProceso,
} from "../src/dominio/compartido/actor.ts";
import { crearAuditable } from "../src/dominio/compartido/auditable.ts";
import { catalogo } from "../src/dominio/compartido/errores/catalogo.ts";
import { nuevoError } from "../src/dominio/compartido/errores/error-sistema.ts";
import {
  generarCodigoLegible,
  identificadorDesde,
} from "../src/dominio/compartido/identificador.ts";
import {
  crearImporte,
  type Importe,
  type Moneda,
} from "../src/dominio/compartido/importe.ts";
import { type Reloj, RelojFijo } from "../src/dominio/compartido/reloj.ts";
import {
  cicloServicio,
  ESTADO_INICIAL,
  type EstadoServicio,
  type ModalidadDeFacturacion,
  PREFIJO_DE_CODIGO,
} from "../src/dominio/servicios/estados.ts";
import {
  type AlmacenDocumentos,
  referenciaDesde,
} from "../src/puertos/almacen-documentos.ts";
import type { DatosAbm } from "../src/puertos/repositorios/abm.ts";
import type { DatosUsuario } from "../src/puertos/repositorios/usuarios.ts";
import { sembrarCobros } from "./seed-cobros.ts";
import { pdfDeUnaLinea, sembrarCotizaciones } from "./seed-cotizaciones.ts";
import { sembrarCuotas } from "./seed-cuotas.ts";
import { sembrarOrdenesYFacturas } from "./seed-ordenes-y-facturas.ts";
import { sembrarPlanificacion } from "./seed-planificacion.ts";

/** Lo que la semilla necesita de afuera: lo arma `scripts/db-seed.ts`. */
export type OpcionesSemilla = {
  /** `ADMIN_INICIAL_EMAIL`, ya validado como email. */
  readonly adminInicialEmail: string;
  readonly reloj: Reloj;
  /** Dónde se guardan los PDF de las cotizaciones de demostración (F2-05). */
  readonly almacen: AlmacenDocumentos;
  /** `APP_ENTORNO`: los datos de demostración no se siembran en `servidor`. */
  readonly appEntorno: "local" | "ci" | "servidor";
};

/** El actor de lo que crea la semilla. */
function actorSemilla(): Actor {
  const proceso = crearNombreProceso("db-seed");
  if (!proceso.ok) {
    throw nuevoError(catalogo.INF_0001, { motivo: proceso.error });
  }
  return { tipo: "sistema", proceso: proceso.valor };
}

/** Claves de `configuracion` con su valor por defecto. */
const CONFIGURACION_POR_DEFECTO: ReadonlyArray<{
  readonly clave: string;
  readonly valor: string;
}> = [
  // IA (F0-28, ADR 0026): dólares con punto decimal, hasta seis decimales.
  // Valores inventados de arranque.
  // El tope de gasto del mes: si el gasto del mes más el costo estimado de
  // la llamada lo supera, `interpretar` no llama y lanza IA-0001.
  // Costo estimado de una llamada, para el perfil que no tenga su propia
  // clave `ia.costo_estimado_usd.<perfil>`.
  { clave: "ia.costo_estimado_usd.defecto", valor: "0.01" },
  // Los días que cuenta «Vence en los próximos N días» en el inicio.
  { clave: "calendario.dias_de_aviso", valor: "30" },
];

/**
 * Claves que se siembran **solo si faltan**: un administrador las cambia desde
 * Configuración y el seed no pisa lo que ya cargó (A1).
 */
const CONFIGURACION_SOLO_SI_FALTA: ReadonlyArray<{
  readonly clave: string;
  readonly valor: string;
}> = [
  // El tope de gasto del mes en IA (USD): si el gasto del mes más el costo
  // estimado de la llamada lo supera, `interpretar` no llama y lanza IA-0001.
  { clave: "ia.tope_mensual_usd", valor: "2.00" },
  // El modelo con visión que lee comprobantes y certificados (OpenRouter).
  { clave: "ia.modelo.lectura", valor: "google/gemini-2.5-flash-lite" },
  // Lo que se estima que cuesta una lectura de comprobante o de certificado.
  { clave: "ia.costo_estimado_usd.lectura-comprobante", valor: "0.005" },
  { clave: "ia.costo_estimado_usd.lectura-retencion", valor: "0.005" },
  // El modelo del asistente del chat (con herramientas) y lo que se estima que cuesta cada vuelta (A2).
  { clave: "ia.modelo.asistente", valor: "google/gemini-2.5-flash-lite" },
  { clave: "ia.costo_estimado_usd.asistente", valor: "0.002" },
];

/**
 * Inserta las claves de `configuracion` que todavía no existen y actualiza
 * las que cambiaron de valor. **Idempotente**: si una clave ya tiene el valor
 * por defecto, no la toca (ni una escritura), así correrla dos veces deja la
 * base exactamente igual, `id` y `creado_en` incluidos. Después, el
 * administrador inicial (`sembrarAdministradorInicial`), también idempotente.
 */
export async function sembrar(
  prisma: PrismaClient,
  opciones: OpcionesSemilla,
): Promise<void> {
  for (const { clave, valor } of CONFIGURACION_POR_DEFECTO) {
    const existente = await prisma.configuracion.findUnique({
      where: { clave },
    });
    if (existente === null) {
      await prisma.configuracion.create({ data: { clave, valor } });
    } else if (existente.valor !== valor) {
      await prisma.configuracion.update({ where: { clave }, data: { valor } });
    }
  }
  for (const { clave, valor } of CONFIGURACION_SOLO_SI_FALTA) {
    const existente = await prisma.configuracion.findUnique({
      where: { clave },
    });
    if (existente === null) {
      await prisma.configuracion.create({ data: { clave, valor } });
    }
  }
  await sembrarAdministradorInicial(prisma, opciones);
  await sembrarPadronDeObligaciones(
    prisma,
    actorSemilla(),
    aInstante(opciones.reloj.ahora()),
  );
  if (opciones.appEntorno !== "servidor") {
    await sembrarGruposDeDemostracion(prisma, opciones.reloj);
    await sembrarClientesDeDemostracion(prisma, opciones.reloj);
    await sembrarSitiosDeDemostracion(prisma, opciones.reloj);
    await sembrarCamionesDeDemostracion(prisma, opciones.reloj);
    await sembrarTiposDeServicio(prisma, opciones.reloj);
    await sembrarPlantillasDeHitos(prisma, opciones.reloj);
    await sembrarCentrosDeCosto(prisma, opciones.reloj);
    await sembrarCuentas(prisma, opciones.reloj);
    await sembrarServicios(prisma, opciones);
    await sembrarEgresos(prisma, opciones);
    await sembrarPagos(prisma, opciones.reloj);
    await sembrarFacturaDelExterior(prisma);
    await sembrarFacturaDeCombustible(prisma);
    await sembrarCotizaciones(prisma, actorSemilla(), opciones);
    await sembrarOrdenesYFacturas(prisma, actorSemilla(), opciones);
    await sembrarCobros(prisma, actorSemilla(), opciones);
    await sembrarCuotas(prisma, actorSemilla(), opciones.reloj);
    await sembrarPlanificacion(prisma, actorSemilla(), opciones);
  }
}

/**
 * Las columnas únicas de la base comparan con `lower(...)`: para saber si una
 * fila "ya existe" hay que comparar igual, o un nombre que alguien pasó a
 * minúsculas se vuelve a crear y la base lo rechaza.
 */
function igual(valor: string): { equals: string; mode: "insensitive" } {
  return { equals: valor, mode: "insensitive" };
}

/** Inventados y genéricos: no nombran a nadie (AGENTS.md, regla 1). */
const GRUPOS_DE_DEMOSTRACION = ["Grupo Norte", "Grupo Centro", "Grupo Sur"];

/**
 * Da de alta cada grupo de demostración si **nunca hubo** uno con ese nombre:
 * a uno que alguien cambió o dio de baja no lo repone.
 */
async function sembrarGruposDeDemostracion(
  prisma: PrismaClient,
  reloj: Reloj,
): Promise<void> {
  const actor = actorSemilla();
  await prisma.$transaction(async (tx) => {
    const grupos = repositorioAbmPrisma(tx, "Grupo");
    for (const nombre of GRUPOS_DE_DEMOSTRACION) {
      if (
        (await tx.grupo.findFirst({ where: { nombre: igual(nombre) } })) !==
        null
      ) {
        continue;
      }
      await grupos.crear(
        actor,
        crearAuditable(
          {
            id: identificadorDesde<string>(crearGeneradorIdCrypto().generar()),
            nombre,
            observaciones: null,
          },
          actor,
          reloj,
        ),
      );
    }
  });
}

type DatosCliente = DatosAbm<"Cliente">;

/** Lo común a los clientes de demostración; cada uno cambia lo suyo. */
const CLIENTE_BASE: DatosCliente = {
  razonSocial: "",
  cuit: "",
  condicionIva: "responsable_inscripto",
  domicilio: "Calle Falsa 123",
  localidad: "Ciudad Ejemplo",
  provincia: "cordoba",
  codigoPostal: "X5000",
  esCliente: true,
  nombreCorto: null,
  grupoId: null,
  contactoNombre: null,
  contactoTelefono: null,
  contactoEmail: null,
  emailFacturacion: null,
  observaciones: null,
};

/** Inventados: los CUIT tienen cuerpo `30-0000000x` y su dígito calculado. */
const CLIENTES_DE_DEMOSTRACION: readonly {
  readonly datos: Partial<DatosCliente>;
  readonly grupo: string | null;
}[] = [
  {
    datos: {
      razonSocial: "Empresa Ejemplo Uno S.A.",
      cuit: "30000000015",
      nombreCorto: "Ejemplo Uno",
      contactoNombre: "Persona de Ejemplo",
      contactoEmail: "contacto@ejemplo.test",
      emailFacturacion: "facturas@ejemplo.test",
    },
    grupo: "Grupo Norte",
  },
  {
    datos: {
      razonSocial: "Empresa Ejemplo Dos S.R.L.",
      cuit: "30000000023",
      condicionIva: "monotributo",
      provincia: "santa_fe",
      localidad: "Pueblo Ejemplo",
      codigoPostal: "S2000",
    },
    grupo: null,
  },
  {
    datos: {
      razonSocial: "Servicios Ejemplo Tres S.A.",
      cuit: "30000000031",
    },
    grupo: "Grupo Centro",
  },
  {
    datos: {
      razonSocial: "Proveedora Ejemplo Cinco S.A.",
      cuit: "30000000058",
      esCliente: false,
      provincia: "mendoza",
      codigoPostal: "M5500",
    },
    grupo: null,
  },
];

/**
 * Da de alta cada cliente de demostración si **nunca hubo** uno con ese CUIT
 * ni con esa razón social (las dos son únicas; como los grupos), con su grupo
 * si ese grupo sigue existiendo.
 */
async function sembrarClientesDeDemostracion(
  prisma: PrismaClient,
  reloj: Reloj,
): Promise<void> {
  const actor = actorSemilla();
  await prisma.$transaction(async (tx) => {
    const clientes = repositorioAbmPrisma(tx, "Cliente");
    for (const { datos, grupo } of CLIENTES_DE_DEMOSTRACION) {
      const cuit = datos.cuit ?? "";
      const yaExiste = await tx.cliente.findFirst({
        where: {
          OR: [
            { cuit: igual(cuit) },
            { razonSocial: igual(datos.razonSocial ?? "") },
          ],
        },
      });
      if (yaExiste !== null) {
        continue;
      }
      const grupoVigente =
        grupo === null
          ? null
          : await tx.grupo.findFirst({
              where: { nombre: grupo, eliminadoEn: null },
            });
      await clientes.crear(
        actor,
        crearAuditable(
          {
            ...CLIENTE_BASE,
            ...datos,
            grupoId: grupoVigente?.id ?? null,
            id: identificadorDesde<string>(crearGeneradorIdCrypto().generar()),
          },
          actor,
          reloj,
        ),
      );
    }
  });
}

/** Desde F4-01, tres con regla de vencimiento: plazos inventados, no los de ningún caso real. */
const TIPOS_DE_SERVICIO_DE_DEMOSTRACION: readonly {
  readonly nombre: string;
  readonly descripcion: string;
  readonly modalidad: "puntual" | "recurrente";
  readonly vencimientoMeses: number | null;
  readonly vencimientoMesesAntiguos: number | null;
  readonly antiguedadCorteAnios: number | null;
}[] = [
  {
    nombre: "Auditoría de tanques",
    descripcion: "Relevamiento y verificación del estado de tanques.",
    modalidad: "puntual",
    vencimientoMeses: 12,
    vencimientoMesesAntiguos: null,
    antiguedadCorteAnios: null,
  },
  {
    nombre: "Logística",
    descripcion: "Traslado y coordinación de cargas.",
    modalidad: "puntual",
    vencimientoMeses: null,
    vencimientoMesesAntiguos: null,
    antiguedadCorteAnios: null,
  },
  {
    nombre: "Certificación de camiones",
    descripcion: "Verificación y certificación de camiones.",
    modalidad: "puntual",
    vencimientoMeses: 60,
    vencimientoMesesAntiguos: 36,
    antiguedadCorteAnios: 10,
  },
  {
    nombre: "Informes",
    descripcion: "Informes técnicos a pedido.",
    modalidad: "puntual",
    vencimientoMeses: 24,
    vencimientoMesesAntiguos: null,
    antiguedadCorteAnios: null,
  },
  {
    nombre: "Servicio de operación / alquiler de tanques",
    descripcion: "Operación o alquiler de tanques, con servicio continuo.",
    modalidad: "recurrente",
    vencimientoMeses: null,
    vencimientoMesesAntiguos: null,
    antiguedadCorteAnios: null,
  },
];

/** Da de alta cada tipo de servicio si **nunca hubo** uno con ese nombre (como los grupos). */
async function sembrarTiposDeServicio(
  prisma: PrismaClient,
  reloj: Reloj,
): Promise<void> {
  const actor = actorSemilla();
  await prisma.$transaction(async (tx) => {
    const tipos = repositorioAbmPrisma(tx, "TipoServicio");
    for (const datos of TIPOS_DE_SERVICIO_DE_DEMOSTRACION) {
      if (
        (await tx.tipoServicio.findFirst({
          where: { nombre: igual(datos.nombre) },
        })) !== null
      ) {
        continue;
      }
      await tipos.crear(
        actor,
        crearAuditable(
          {
            ...datos,
            activo: true,
            id: identificadorDesde<string>(crearGeneradorIdCrypto().generar()),
          },
          actor,
          reloj,
        ),
      );
    }
  });
}

/** Genéricas (sin tipo de servicio), inventadas. */
const PLANTILLAS_DE_HITOS_DE_DEMOSTRACION: readonly {
  readonly nombre: string;
  readonly hitos: readonly string[];
}[] = [
  {
    nombre: "Inspección estándar",
    hitos: [
      "Reunión de arranque con el cliente",
      "Relevamiento del sitio",
      "Informe de resultados",
    ],
  },
  {
    nombre: "Obra con movilización",
    hitos: [
      "Movilización de equipos",
      "Ejecución de los trabajos",
      "Desmovilización",
      "Acta de cierre",
    ],
  },
];

/** Da de alta cada plantilla de hitos si **nunca hubo** una con ese nombre (como los grupos). */
async function sembrarPlantillasDeHitos(
  prisma: PrismaClient,
  reloj: Reloj,
): Promise<void> {
  const actor = actorSemilla();
  await prisma.$transaction(async (tx) => {
    const plantillas = repositorioAbmPrisma(tx, "PlantillaHitos");
    for (const { nombre, hitos } of PLANTILLAS_DE_HITOS_DE_DEMOSTRACION) {
      if (
        (await tx.plantillaHitos.findFirst({
          where: { nombre: igual(nombre) },
        })) !== null
      ) {
        continue;
      }
      await plantillas.crear(
        actor,
        crearAuditable(
          {
            id: identificadorDesde<string>(crearGeneradorIdCrypto().generar()),
            nombre,
            tipoServicioId: null,
            hitos,
          },
          actor,
          reloj,
        ),
      );
    }
  });
}

const CUENTAS_DE_DEMOSTRACION: readonly {
  readonly nombre: string;
  readonly tipo: "banco" | "efectivo" | "cartera";
  readonly moneda: Moneda;
}[] = [
  {
    nombre: "Banco Ejemplo Uno — cuenta corriente",
    tipo: "banco",
    moneda: "ARS",
  },
  {
    nombre: "Banco Ejemplo Dos — cuenta corriente",
    tipo: "banco",
    moneda: "ARS",
  },
  { nombre: "Cheques en cartera", tipo: "cartera", moneda: "ARS" },
  { nombre: "Banco Ejemplo Uno — dólares", tipo: "banco", moneda: "USD" },
  { nombre: "Caja", tipo: "efectivo", moneda: "ARS" },
];

/** Da de alta cada cuenta si **nunca hubo** una con ese nombre (como los grupos). */
async function sembrarCuentas(
  prisma: PrismaClient,
  reloj: Reloj,
): Promise<void> {
  const actor = actorSemilla();
  await prisma.$transaction(async (tx) => {
    const cuentas = repositorioAbmPrisma(tx, "Cuenta");
    for (const datos of CUENTAS_DE_DEMOSTRACION) {
      if (
        (await tx.cuenta.findFirst({
          where: { nombre: igual(datos.nombre) },
        })) !== null
      ) {
        continue;
      }
      await cuentas.crear(
        actor,
        crearAuditable(
          {
            ...datos,
            proveedorId: null,
            observaciones: null,
            activa: true,
            id: identificadorDesde<string>(crearGeneradorIdCrypto().generar()),
          },
          actor,
          reloj,
        ),
      );
      if (datos === CUENTAS_DE_DEMOSTRACION[0]) {
        const cuenta = await tx.cuenta.findFirstOrThrow({
          where: { nombre: datos.nombre, eliminadoEn: null },
          select: { id: true },
        });
        const en = aInstante(reloj.ahora());
        const fecha = "2026-01-01";
        const centavos = 2_500_000n;
        const autoria = actorAJson(actor);
        await tx.cuenta.update({
          where: { id: cuenta.id },
          data: {
            saldoInicialFecha: new Date(`${fecha}T00:00:00.000Z`),
            saldoInicialCentavos: centavos,
            actualizadoEn: en,
            actualizadoPor: autoria,
          },
        });
        await tx.auditoria.create({
          data: {
            entidad: "Cuenta",
            entidadId: cuenta.id,
            accion: "actualizar",
            actor: autoria,
            en,
            antes: { saldoInicialFecha: null, saldoInicialCentavos: null },
            despues: {
              saldoInicialFecha: fecha,
              saldoInicialCentavos: String(centavos),
            },
          },
        });
      }
    }
  });
}

/**
 * Da de alta el administrador inicial si **no hay ningún usuario con ese
 * email** (sin distinguir mayúsculas), con su auditoría, en una transacción.
 * Si ya existe —con cualquier rol o estado— no lo toca: la semilla no
 * reactiva a un revocado ni le devuelve el rol a nadie. A los demás usuarios
 * no los mira.
 */
async function sembrarAdministradorInicial(
  prisma: PrismaClient,
  { adminInicialEmail, reloj }: OpcionesSemilla,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const usuarios = crearRepositorioUsuariosPrisma(tx);
    if ((await usuarios.buscarPorEmail(adminInicialEmail)) !== null) {
      return;
    }
    const actor = actorSemilla();
    const admin = crearAuditable<DatosUsuario>(
      {
        id: identificadorDesde<"Usuario">(crearGeneradorIdCrypto().generar()),
        email: adminInicialEmail.trim().toLowerCase(),
        nombre: null,
        rol: "administrador",
        estado: "activo",
      },
      actor,
      reloj,
    );
    await usuarios.crear(actor, admin);
  });
}

const CENTROS_DE_COSTO_DE_DEMOSTRACION: readonly {
  readonly nombre: string;
  readonly clase: string;
  readonly descripcion: string;
}[] = [
  {
    nombre: "Servicios a clientes",
    clase: "proyecto",
    descripcion: "Gastos de los servicios que se facturan a clientes.",
  },
  {
    nombre: "Administración",
    clase: "gestion_administrativa",
    descripcion: "Gastos generales de la administración.",
  },
  {
    nombre: "Vehículos",
    clase: "gestion_administrativa",
    descripcion: "Combustible, patentes y mantenimiento de los vehículos.",
  },
  {
    nombre: "Capacitaciones",
    clase: "fuera_de_rentabilidad",
    descripcion: "Cursos y formación del personal.",
  },
  {
    nombre: "Compra de activos",
    clase: "fuera_de_rentabilidad",
    descripcion: "Equipamiento y bienes de uso.",
  },
];

/** Da de alta cada centro de costo si **nunca hubo** uno con ese nombre (como los grupos). */
async function sembrarCentrosDeCosto(
  prisma: PrismaClient,
  reloj: Reloj,
): Promise<void> {
  const actor = actorSemilla();
  await prisma.$transaction(async (tx) => {
    const centros = repositorioAbmPrisma(tx, "CentroCosto");
    for (const datos of CENTROS_DE_COSTO_DE_DEMOSTRACION) {
      if (
        (await tx.centroCosto.findFirst({
          where: { nombre: igual(datos.nombre) },
        })) !== null
      ) {
        continue;
      }
      await centros.crear(
        actor,
        crearAuditable(
          {
            ...datos,
            activo: true,
            id: identificadorDesde<string>(crearGeneradorIdCrypto().generar()),
          },
          actor,
          reloj,
        ),
      );
    }
  });
}

type DatosSitio = DatosAbm<"Sitio">;

/** Lo común a los sitios de demostración; cada uno cambia lo suyo. */
const SITIO_BASE: Omit<DatosSitio, "clienteId"> = {
  nombre: "",
  provincia: "cordoba",
  localidad: "Villa Ejemplo",
  direccion: null,
  latitud: null,
  longitud: null,
  cantidadTanques: 1,
  capacidadTotalLitros: 20000,
  observaciones: null,
};

/** Inventados y evidentemente ficticios; solo el primero lleva coordenadas, redondas. */
const SITIOS_DE_DEMOSTRACION: readonly {
  readonly cuit: string;
  readonly datos: Partial<DatosSitio>;
}[] = [
  {
    cuit: "30000000015",
    datos: {
      nombre: "Planta Ejemplo Norte",
      direccion: "Ruta Ficticia km 10",
      latitud: -30,
      longitud: -65,
      cantidadTanques: 4,
      capacidadTotalLitros: 120000,
    },
  },
  {
    cuit: "30000000015",
    datos: {
      nombre: "Planta Ejemplo Sur",
      localidad: "Pueblo Ejemplo",
      cantidadTanques: 2,
      capacidadTotalLitros: 40000,
    },
  },
  {
    cuit: "30000000023",
    datos: {
      nombre: "Estación Ejemplo Este",
      provincia: "santa_fe",
      localidad: "Pueblo Ejemplo",
      cantidadTanques: 3,
      capacidadTotalLitros: 60000,
    },
  },
  {
    cuit: "30000000023",
    datos: { nombre: "Depósito Ejemplo", provincia: "santa_fe" },
  },
  {
    cuit: "30000000031",
    datos: {
      nombre: "Base Ejemplo Centro",
      cantidadTanques: 6,
      capacidadTotalLitros: 250000,
    },
  },
];

/**
 * Da de alta cada sitio de demostración si **nunca hubo** uno con ese nombre
 * para ese cliente (como los grupos), siempre que el cliente siga vigente.
 */
async function sembrarSitiosDeDemostracion(
  prisma: PrismaClient,
  reloj: Reloj,
): Promise<void> {
  const actor = actorSemilla();
  await prisma.$transaction(async (tx) => {
    const sitios = repositorioAbmPrisma(tx, "Sitio");
    for (const { cuit, datos } of SITIOS_DE_DEMOSTRACION) {
      const cliente = await tx.cliente.findFirst({
        where: { cuit, eliminadoEn: null },
      });
      const nombre = datos.nombre ?? "";
      if (
        cliente === null ||
        (await tx.sitio.findFirst({
          where: { clienteId: cliente.id, nombre: igual(nombre) },
        })) !== null
      ) {
        continue;
      }
      await sitios.crear(
        actor,
        crearAuditable(
          {
            ...SITIO_BASE,
            ...datos,
            clienteId: cliente.id,
            id: identificadorDesde<string>(crearGeneradorIdCrypto().generar()),
          },
          actor,
          reloj,
        ),
      );
    }
  });
}

type DatosCamion = DatosAbm<"Camion">;

/** Lo común a los camiones de demostración; cada uno cambia lo suyo. */
const CAMION_BASE: Omit<DatosCamion, "clienteId" | "patenteTractor"> = {
  tipo: "semi_con_cisterna",
  marcaTractor: "Marca Ejemplo",
  anioTractor: 2018,
  patenteCisterna: null,
  marcaCisterna: "Marca Ejemplo",
  anioCisterna: 2021,
  capacidadLitros: 30000,
  observaciones: null,
};

/** Inventados: patentes `ZZ…ZZ`, marcas genéricas. Dos semis, un chasis y un otro. */
const CAMIONES_DE_DEMOSTRACION: readonly {
  readonly cuit: string;
  readonly datos: Partial<DatosCamion> & Pick<DatosCamion, "patenteTractor">;
}[] = [
  {
    cuit: "30000000015",
    datos: { patenteTractor: "ZZ001ZZ", patenteCisterna: "ZZ101ZZ" },
  },
  {
    cuit: "30000000015",
    datos: {
      patenteTractor: "ZZ002ZZ",
      patenteCisterna: "ZZ102ZZ",
      anioTractor: 2012,
      anioCisterna: 2015,
      capacidadLitros: 36000,
    },
  },
  {
    cuit: "30000000023",
    datos: {
      patenteTractor: "ZZ003ZZ",
      tipo: "chasis",
      anioTractor: 2020,
      marcaCisterna: null,
      anioCisterna: null,
      capacidadLitros: 12000,
    },
  },
  {
    cuit: "30000000031",
    datos: {
      patenteTractor: "ZZ004ZZ",
      tipo: "otro",
      marcaCisterna: null,
      anioCisterna: null,
      capacidadLitros: 8000,
      observaciones: "Camión de demostración",
    },
  },
];

/**
 * Da de alta cada camión de demostración si **nunca hubo** uno con esa patente
 * de tractor ni con esa patente de cisterna (las dos son únicas; como los
 * sitios), siempre que el cliente siga vigente.
 */
async function sembrarCamionesDeDemostracion(
  prisma: PrismaClient,
  reloj: Reloj,
): Promise<void> {
  const actor = actorSemilla();
  await prisma.$transaction(async (tx) => {
    const camiones = repositorioAbmPrisma(tx, "Camion");
    for (const { cuit, datos } of CAMIONES_DE_DEMOSTRACION) {
      const cliente = await tx.cliente.findFirst({
        where: { cuit, eliminadoEn: null },
      });
      if (
        cliente === null ||
        (await tx.camion.findFirst({
          where: {
            OR: [
              { patenteTractor: igual(datos.patenteTractor) },
              ...(datos.patenteCisterna == null
                ? []
                : [{ patenteCisterna: igual(datos.patenteCisterna) }]),
            ],
          },
        })) !== null
      ) {
        continue;
      }
      await camiones.crear(
        actor,
        crearAuditable(
          {
            ...CAMION_BASE,
            ...datos,
            clienteId: cliente.id,
            id: identificadorDesde<string>(crearGeneradorIdCrypto().generar()),
          },
          actor,
          reloj,
        ),
      );
    }
  });
}

/** Inventados: conceptos genéricos y montos redondos, en pesos y en dólares, de dos meses y de distintos centros. */
const EGRESOS_DE_DEMOSTRACION: readonly {
  readonly fecha: string;
  readonly concepto: string;
  readonly centro: string;
  readonly cuitProveedor: string | null;
  readonly numeroComprobante: string | null;
  readonly centavos: bigint;
  readonly moneda: Moneda;
  readonly vencimiento: string | null;
  /** El título de un servicio de demostración: lo llevan los de un centro de proyecto (F2-08). */
  readonly servicio?: string;
  /** El nombre del PDF de comprobante, generado en código. */
  readonly comprobante?: string;
}[] = [
  {
    fecha: "2026-09-03",
    concepto: "Combustible",
    centro: "Vehículos",
    cuitProveedor: null,
    numeroComprobante: null,
    centavos: 15_000_000n,
    moneda: "ARS",
    vencimiento: null,
  },
  {
    fecha: "2026-09-15",
    concepto: "Honorarios contables",
    centro: "Administración",
    cuitProveedor: "30000000031",
    numeroComprobante: "0001-00000010",
    centavos: 50_000_000n,
    moneda: "ARS",
    vencimiento: "2026-09-30",
  },
  {
    fecha: "2026-09-22",
    concepto: "Curso de capacitación",
    centro: "Capacitaciones",
    cuitProveedor: "30000000058",
    numeroComprobante: "0002-00000020",
    centavos: 80_000n,
    moneda: "USD",
    vencimiento: "2026-10-10",
  },
  {
    fecha: "2026-10-01",
    concepto: "Repuestos para el servicio",
    centro: "Servicios a clientes",
    cuitProveedor: "30000000058",
    numeroComprobante: "0002-00000021",
    centavos: 32_500_000n,
    moneda: "ARS",
    vencimiento: null,
    servicio: "Operación de tanques — ejemplo",
    comprobante: "factura-0002-00000021.pdf",
  },
  {
    fecha: "2026-10-05",
    concepto: "Notebook para el equipo",
    centro: "Compra de activos",
    cuitProveedor: null,
    numeroComprobante: null,
    centavos: 120_000n,
    moneda: "USD",
    vencimiento: null,
  },
  {
    fecha: "2026-10-12",
    concepto: "Combustible",
    centro: "Vehículos",
    cuitProveedor: null,
    numeroComprobante: null,
    centavos: 18_000_000n,
    moneda: "ARS",
    vencimiento: null,
  },
];

/**
 * Da de alta cada egreso de demostración si **nunca hubo** uno con esa fecha y
 * ese concepto. Va después de los servicios: los de proyecto dicen de cuál son.
 */
async function sembrarEgresos(
  prisma: PrismaClient,
  { reloj, almacen }: OpcionesSemilla,
): Promise<void> {
  const actor = actorSemilla();
  await prisma.$transaction(async (tx) => {
    const egresos = repositorioAbmPrisma(tx, "Egreso");
    const proveedores = repositorioAbmPrisma(tx, "Proveedor");
    const documentos = crearRepositorioDocumentosPrisma(tx);
    for (const demo of EGRESOS_DE_DEMOSTRACION) {
      const centro = await tx.centroCosto.findFirst({
        where: { nombre: demo.centro, eliminadoEn: null },
      });
      const cliente =
        demo.cuitProveedor === null
          ? null
          : await tx.cliente.findFirst({
              where: { cuit: demo.cuitProveedor, eliminadoEn: null },
            });
      // R9: el egreso apunta a un proveedor (tabla aparte), no a un cliente.
      let proveedor =
        cliente === null
          ? null
          : await tx.proveedor.findFirst({
              where: { cuit: cliente.cuit, eliminadoEn: null },
            });
      if (cliente !== null && proveedor === null) {
        await proveedores.crear(
          actor,
          crearAuditable(
            {
              razonSocial: cliente.razonSocial,
              nombreCorto: null,
              cuit: cliente.cuit,
              rubro: null,
              contacto: null,
              email: null,
              telefono: null,
              clienteId: cliente.id,
              condicionIva: null,
              delExterior: false,
              observaciones: null,
              paraRevisar: false,
              id: identificadorDesde<string>(
                crearGeneradorIdCrypto().generar(),
              ),
            },
            actor,
            reloj,
          ),
        );
        proveedor = await tx.proveedor.findFirst({
          where: { cuit: cliente.cuit, eliminadoEn: null },
        });
      }
      if (
        centro === null ||
        (await tx.egreso.findFirst({
          where: {
            fecha: new Date(`${demo.fecha}T00:00:00.000Z`),
            concepto: demo.concepto,
          },
        })) !== null
      ) {
        continue;
      }
      const servicio =
        demo.servicio === undefined
          ? null
          : await tx.servicio.findFirst({
              where: { titulo: demo.servicio, eliminadoEn: null },
            });
      let comprobanteId: string | null = null;
      if (servicio !== null && demo.comprobante !== undefined) {
        const bytes = pdfDeUnaLinea("Comprobante de ejemplo");
        const id = identificadorDesde<string>(
          crearGeneradorIdCrypto().generar(),
        );
        comprobanteId = id;
        await documentos.crear(
          actor,
          crearAuditable(
            {
              id,
              referencia: await almacen.guardar(
                referenciaDesde(`documentos/semilla/egreso-${servicio.id}`),
                bytes,
                "application/pdf",
              ),
              nombre: demo.comprobante,
              tipoMime: "application/pdf",
              tamano: bytes.length,
            },
            actor,
            reloj,
          ),
        );
      }
      await egresos.crear(
        actor,
        crearAuditable(
          {
            fecha: demo.fecha,
            concepto: demo.concepto,
            centroCostoId: centro.id,
            proveedorId: proveedor?.id ?? null,
            numeroComprobante: demo.numeroComprobante,
            importe: crearImporte(demo.centavos, demo.moneda),
            cambio:
              demo.moneda === "USD"
                ? {
                    valor: { numerador: 1200n, denominador: 1n },
                    fuente: "Cotización de ejemplo",
                  }
                : null,
            vencimiento: demo.vencimiento,
            servicioId: servicio?.id ?? null,
            comprobanteId,
            observaciones: null,
            tipoComprobante: null,
            puntoVenta: null,
            numeroComprobanteFiscal: null,
            periodoFiscal: null,
            id: identificadorDesde<string>(crearGeneradorIdCrypto().generar()),
          },
          actor,
          reloj,
        ),
      );
    }
  });
}

/** Inventados. Uno salda su egreso, otro lo deja a medias y el tercero es en dólares, pagado desde una cuenta en pesos con un tipo de cambio redondo. */
const PAGOS_DE_DEMOSTRACION: readonly {
  readonly fechaDelEgreso: string;
  readonly conceptoDelEgreso: string;
  readonly cuenta: string;
  readonly fecha: string;
  readonly importe: Importe<Moneda>;
  readonly salida: Importe<Moneda>;
  readonly cambioValor: { numerador: bigint; denominador: bigint } | null;
  readonly cambioFuente: string | null;
}[] = [
  {
    fechaDelEgreso: "2026-09-03",
    conceptoDelEgreso: "Combustible",
    cuenta: "Caja",
    fecha: "2026-09-05",
    importe: crearImporte(15_000_000n, "ARS"),
    salida: crearImporte(15_000_000n, "ARS"),
    cambioValor: null,
    cambioFuente: null,
  },
  {
    fechaDelEgreso: "2026-09-15",
    conceptoDelEgreso: "Honorarios contables",
    cuenta: "Banco Ejemplo Uno — cuenta corriente",
    fecha: "2026-09-28",
    importe: crearImporte(20_000_000n, "ARS"),
    salida: crearImporte(20_000_000n, "ARS"),
    cambioValor: null,
    cambioFuente: null,
  },
  {
    fechaDelEgreso: "2026-09-22",
    conceptoDelEgreso: "Curso de capacitación",
    cuenta: "Banco Ejemplo Dos — cuenta corriente",
    fecha: "2026-10-02",
    importe: crearImporte(30_000n, "USD"),
    salida: crearImporte(36_000_000n, "ARS"),
    cambioValor: { numerador: 1200n, denominador: 1n },
    cambioFuente: "Cotización de ejemplo",
  },
];

/** Carga cada pago de demostración si **nunca hubo** un pago de ese egreso (uno anulado cuenta: no lo repone). */
async function sembrarPagos(prisma: PrismaClient, reloj: Reloj): Promise<void> {
  const actor = actorSemilla();
  await prisma.$transaction(async (tx) => {
    const pagos = crearRepositorioPagosPrisma(tx);
    for (const demo of PAGOS_DE_DEMOSTRACION) {
      const egreso = await tx.egreso.findFirst({
        where: {
          fecha: new Date(`${demo.fechaDelEgreso}T00:00:00.000Z`),
          concepto: demo.conceptoDelEgreso,
        },
      });
      const cuenta = await tx.cuenta.findFirst({
        where: { nombre: demo.cuenta, eliminadoEn: null },
      });
      if (
        egreso === null ||
        cuenta === null ||
        (await tx.pago.findFirst({ where: { egresoId: egreso.id } })) !== null
      ) {
        continue;
      }
      await pagos.crear(
        actor,
        crearAuditable(
          {
            id: identificadorDesde<string>(crearGeneradorIdCrypto().generar()),
            egresoId: egreso.id,
            fecha: demo.fecha,
            importe: demo.importe,
            cuentaId: cuenta.id,
            salida: demo.salida,
            cambioValor: demo.cambioValor,
            cambioFuente: demo.cambioFuente,
            observaciones: null,
          },
          actor,
          reloj,
        ),
      );
    }
  });
}

/** Inventados: `estados` son los cambios después del alta, en orden. */
const SERVICIOS_DE_DEMOSTRACION: readonly {
  readonly cuit: string;
  readonly tipo: string;
  readonly titulo: string;
  readonly fechaPedido: string;
  readonly vigencia: readonly [desde: string, hasta: string] | null;
  readonly estados: readonly EstadoServicio[];
  readonly sitios: readonly string[];
  /** La modalidad de facturación (F3-03): la eligen los que tienen facturas y el mensual. */
  readonly facturacion: ModalidadDeFacturacion | null;
}[] = [
  {
    cuit: "30000000015",
    tipo: "Auditoría de tanques",
    titulo: "Auditoría de tanques — ejemplo",
    fechaPedido: "2026-09-28",
    vigencia: null,
    estados: [],
    sitios: ["Planta Ejemplo Norte", "Planta Ejemplo Sur"],
    facturacion: null,
  },
  {
    cuit: "30000000023",
    tipo: "Certificación de camiones",
    titulo: "Certificación de camiones — ejemplo",
    fechaPedido: "2026-09-15",
    vigencia: null,
    estados: ["cotizado"],
    sitios: [],
    facturacion: null,
  },
  {
    cuit: "30000000031",
    tipo: "Servicio de operación / alquiler de tanques",
    titulo: "Operación de tanques — ejemplo",
    fechaPedido: "2026-08-03",
    vigencia: ["2026-09-01", "2027-08-31"],
    estados: ["cotizado", "adjudicado", "en_ejecucion"],
    sitios: [],
    facturacion: "por_hitos",
  },
  {
    cuit: "30000000015",
    tipo: "Informes",
    titulo: "Informe técnico — ejemplo",
    fechaPedido: "2026-07-06",
    vigencia: null,
    estados: [
      "cotizado",
      "adjudicado",
      "en_ejecucion",
      "finalizado",
      "cerrado",
    ],
    sitios: [],
    facturacion: null,
  },
  {
    cuit: "30000000023",
    tipo: "Servicio de operación / alquiler de tanques",
    titulo: "Alquiler mensual de tanques — ejemplo",
    fechaPedido: "2026-07-01",
    vigencia: ["2026-08-01", "2027-07-31"],
    estados: ["cotizado", "adjudicado", "en_ejecucion"],
    sitios: [],
    facturacion: "mensual",
  },
];

/**
 * Da de alta cada servicio de demostración si **nunca hubo** uno con ese título
 * para ese cliente, con el administrador inicial de responsable, su código de
 * la secuencia y su historial de estados, por las reglas del ciclo.
 */
async function sembrarServicios(
  prisma: PrismaClient,
  { adminInicialEmail, reloj }: OpcionesSemilla,
): Promise<void> {
  const actor = actorSemilla();
  await prisma.$transaction(async (tx) => {
    const servicios = crearRepositorioServiciosPrisma(tx);
    const secuencias = crearSecuenciasPrisma(tx);
    const responsable =
      await crearRepositorioUsuariosPrisma(tx).buscarPorEmail(
        adminInicialEmail,
      );
    const ahora = reloj.ahora();
    for (const demo of SERVICIOS_DE_DEMOSTRACION) {
      const cliente = await tx.cliente.findFirst({
        where: { cuit: demo.cuit, eliminadoEn: null },
      });
      const tipo = await tx.tipoServicio.findFirst({
        where: { nombre: demo.tipo, eliminadoEn: null },
      });
      if (
        responsable === null ||
        cliente === null ||
        tipo === null ||
        (await tx.servicio.findFirst({
          where: { clienteId: cliente.id, titulo: demo.titulo },
        })) !== null
      ) {
        continue;
      }
      const codigo = generarCodigoLegible(RelojFijo(ahora), {
        prefijo: PREFIJO_DE_CODIGO,
        secuencia: await secuencias.siguiente(PREFIJO_DE_CODIGO, ahora.anio),
      });
      if (!codigo.ok) {
        throw nuevoError(catalogo.DOM_0006, { motivo: codigo.mensaje });
      }
      const id = identificadorDesde<string>(crearGeneradorIdCrypto().generar());
      await servicios.crear(
        actor,
        crearAuditable(
          {
            id,
            codigo: codigo.codigo,
            clienteId: cliente.id,
            tipoServicioId: tipo.id,
            titulo: demo.titulo,
            modalidad: demo.vigencia === null ? "puntual" : "recurrente",
            responsableId: responsable.valor.id,
            fechaPedido: demo.fechaPedido,
            vigenciaDesde: demo.vigencia?.[0] ?? null,
            vigenciaHasta: demo.vigencia?.[1] ?? null,
            observaciones: null,
            modalidadFacturacion: demo.facturacion,
            fechaInicioEstimada: null,
            fechaInicioReal: null,
            llevaFactura: true,
          },
          actor,
          RelojFijo(ahora),
        ),
      );
      const marca = { en: ahora, actor, origen: null };
      let historial = cicloServicio.crear(ESTADO_INICIAL, marca);
      for (const estado of demo.estados) {
        const siguiente = cicloServicio.agregar(historial, estado, marca);
        if (!siguiente.ok) {
          throw nuevoError(catalogo.DOM_0011, { titulo: demo.titulo, estado });
        }
        historial = siguiente.valor;
      }
      for (const [posicion, evento] of historial.eventos.entries()) {
        await servicios.agregarEvento(actor, id, { ...evento, posicion });
      }
      const sitios = await tx.sitio.findMany({
        where: {
          clienteId: cliente.id,
          nombre: { in: [...demo.sitios] },
          eliminadoEn: null,
        },
      });
      if (sitios.length > 0) {
        await servicios.guardarSitios(
          actor,
          id,
          sitios.map((sitio) => sitio.id),
          ahora,
        );
      }
    }
  });
}

/** B3: una factura del exterior de ejemplo (USD 20, con VEP) de un proveedor ficticio; se carga una sola vez. */
async function sembrarFacturaDelExterior(prisma: PrismaClient): Promise<void> {
  const ahora = new Date("2026-12-07T12:00:00.000Z");
  const dia = (texto: string) => new Date(`${texto}T00:00:00.000Z`);
  const actor = { tipo: "sistema", proceso: "db-seed" } as const;
  await prisma.$transaction(async (tx) => {
    if (
      (await tx.proveedor.findFirst({
        where: { razonSocial: "Software Ejemplo Inc." },
      })) !== null
    ) {
      return;
    }
    const centro = await tx.centroCosto.findFirst({
      where: { eliminadoEn: null },
      orderBy: { nombre: "asc" },
    });
    if (centro === null) {
      return;
    }
    const auditoria = {
      creadoEn: ahora,
      creadoPor: actor,
      actualizadoEn: ahora,
      actualizadoPor: actor,
    };
    const proveedor = await tx.proveedor.create({
      data: {
        razonSocial: "Software Ejemplo Inc.",
        delExterior: true,
        ...auditoria,
      },
    });
    const egreso = await tx.egreso.create({
      data: {
        fecha: dia("2026-11-10"),
        concepto: "Suscripción de software (ejemplo)",
        centroCostoId: centro.id,
        proveedorId: proveedor.id,
        numeroComprobante: "INV-1001",
        importeCentavos: 2000n,
        importeMoneda: "USD",
        cambioNumerador: 1200n,
        cambioDenominador: 1n,
        cambioFuente: "Cotización de ejemplo",
        tipoComprobante: "factura_exterior",
        periodoFiscal: "2026-11",
        ...auditoria,
      },
    });
    await tx.egresoExterior.create({
      data: {
        egresoId: egreso.id,
        pais: "estados_unidos",
        cuitPais: "",
        nif: "NIF-EJEMPLO",
        ivaForma: "vep",
        ivaFecha: dia("2026-11-20"),
        ivaImporteCentavos: 504_000n,
        ivaReferencia: "VEP 0001",
        creditoCentavos: 504_000n,
        actualizadoEn: ahora,
        actualizadoPor: actor,
      },
    });
  });
}

/**
 * Una factura A de combustible ficticia con su desglose: neto e IVA al 21 %,
 * el impuesto a los combustibles y al dióxido de carbono en no gravado y una
 * percepción de Ingresos Brutos de Catamarca; cierra con el total. Se carga
 * una sola vez (si el proveedor ya está, no hace nada).
 */
async function sembrarFacturaDeCombustible(
  prisma: PrismaClient,
): Promise<void> {
  const ahora = new Date("2026-12-10T12:00:00.000Z");
  const actor = { tipo: "sistema", proceso: "db-seed" } as const;
  await prisma.$transaction(async (tx) => {
    const concepto = "Combustible camioneta (ejemplo)";
    // Uno que ya hubo (aunque lo hayan dado de baja) no se repone.
    if ((await tx.egreso.findFirst({ where: { concepto } })) !== null) {
      return;
    }
    const centro = await tx.centroCosto.findFirst({
      where: { eliminadoEn: null },
      orderBy: { nombre: "asc" },
    });
    if (centro === null) {
      return;
    }
    const auditoria = {
      creadoEn: ahora,
      creadoPor: actor,
      actualizadoEn: ahora,
      actualizadoPor: actor,
    };
    // El CUIT es único: si una base local ya tiene un proveedor con él, se usa ese.
    const proveedor =
      (await tx.proveedor.findFirst({
        where: { cuit: "30000000007", eliminadoEn: null },
      })) ??
      (await tx.proveedor.create({
        data: {
          razonSocial: "Estación de Servicio Ejemplo S.R.L.",
          cuit: "30000000007",
          condicionIva: "responsable_inscripto",
          ...auditoria,
        },
      }));
    const egreso = await tx.egreso.create({
      data: {
        fecha: new Date("2026-12-04T00:00:00.000Z"),
        concepto,
        centroCostoId: centro.id,
        proveedorId: proveedor.id,
        tipoComprobante: "factura_a",
        puntoVenta: 7,
        numeroComprobanteFiscal: 4521,
        numeroComprobante: "0007-00004521",
        periodoFiscal: "2026-12",
        importeCentavos: 14_250_000n,
        importeMoneda: "ARS",
        ...auditoria,
      },
    });
    const lineas = [
      { concepto: "neto_21", jurisdiccion: null, importeCentavos: 10_000_000n },
      { concepto: "iva_21", jurisdiccion: null, importeCentavos: 2_100_000n },
      // ICL + IDC.
      {
        concepto: "no_gravado",
        jurisdiccion: null,
        importeCentavos: 1_850_000n,
      },
      {
        concepto: "percepcion_iibb",
        jurisdiccion: "catamarca",
        importeCentavos: 300_000n,
      },
    ];
    for (const linea of lineas) {
      await tx.egresoImporte.create({
        data: { egresoId: egreso.id, ...linea, ...auditoria },
      });
    }
  });
}
