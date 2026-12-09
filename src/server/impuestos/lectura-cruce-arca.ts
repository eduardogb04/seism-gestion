import type { CruceArcaLinea } from "../../adaptadores/prisma/generado/client.ts";
import { esConceptoDeDesglose } from "../../dominio/egresos/desglose.ts";
import {
  CABECERAS_ARCA,
  claveDe,
  claveDeEgreso,
  cruzar,
  type EgresoParaCruce,
  type EgresoParaExcel,
  filaParaExcelArca,
  type LineaArca,
  TIPOS_ARCA,
} from "../../dominio/impuestos/cruce-arca.ts";
import { aPesos } from "../../dominio/impuestos/pesos.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import { aDia, type BaseBancos } from "../bancos/comun.ts";
import { crearXlsx } from "../formatos/xlsx.ts";
import { rechazoDeMensaje } from "../operaciones/ayudas.ts";

export function lineaGuardada(fila: CruceArcaLinea): LineaArca {
  return {
    fila: fila.fila,
    codigoTipo: fila.codigoTipo,
    textoTipo: fila.textoTipo,
    puntoVenta: fila.puntoVenta,
    numero: fila.numero,
    cuit: fila.cuit,
    razonSocial: fila.razonSocial,
    moneda: fila.moneda,
    fecha: aDia(fila.fecha),
    tipo:
      TIPOS_ARCA.find(([, codigo]) => codigo === fila.codigoTipo)?.[0] ?? null,
    netoGravado: fila.netoCentavos,
    noGravado: fila.noGravadoCentavos,
    exento: fila.exentoCentavos,
    iva: fila.ivaCentavos,
    total: fila.totalCentavos,
  };
}

type EgresoLeido = Omit<EgresoParaCruce, "totalCentavos"> &
  EgresoParaExcel & {
    totalCentavos: bigint | null;
  };

export async function egresosDelCruce(
  db: BaseBancos,
  lineas: LineaArca[],
  desde: Date,
  hasta: Date,
): Promise<EgresoLeido[]> {
  const numeros = [...new Set(lineas.map(({ numero }) => numero))];
  const claves = new Set(lineas.map(claveDe));
  // Buscar hasta siete días a cada lado para incluir candidatos de los bordes.
  const margen = 7 * 86_400_000;
  const inicio = new Date(desde.getTime() - margen);
  const fin = new Date(hasta.getTime() + margen);
  const egresos = await db.egreso.findMany({
    where: {
      eliminadoEn: null,
      AND: [
        {
          OR: [
            { tipoComprobante: null },
            {
              tipoComprobante: {
                notIn: [
                  "recibo",
                  "liquidacion",
                  "sin_comprobante",
                  "factura_exterior",
                ],
              },
            },
          ],
        },
        {
          OR: [
            { fecha: { gte: inicio, lte: fin } },
            { numeroComprobanteFiscal: { in: numeros } },
          ],
        },
      ],
    },
    include: {
      proveedor: true,
      centroCosto: { select: { nombre: true } },
      importes: { where: { eliminadoEn: null } },
    },
    orderBy: [{ fecha: "asc" }, { id: "asc" }],
  });
  return egresos.flatMap((e) => {
    const cambio =
      e.cambioNumerador !== null && e.cambioDenominador !== null
        ? { numerador: e.cambioNumerador, denominador: e.cambioDenominador }
        : null;
    const desglose = e.importes.flatMap(({ concepto, importeCentavos }) =>
      esConceptoDeDesglose(concepto)
        ? [{ concepto, centavos: importeCentavos }]
        : [],
    );
    const iva = desglose.reduce(
      (total, fila) =>
        fila.concepto.startsWith("iva_") ? total + fila.centavos : total,
      0n,
    );
    const egreso: EgresoLeido = {
      id: e.id,
      fecha: aDia(e.fecha),
      concepto: e.concepto,
      centroCosto: e.centroCosto.nombre,
      proveedorId: e.proveedorId,
      proveedor: e.proveedor?.razonSocial ?? null,
      cuit: e.proveedor?.cuit ?? null,
      tipo: e.tipoComprobante,
      puntoVenta: e.puntoVenta,
      numero: e.numeroComprobanteFiscal,
      moneda: e.importeMoneda,
      importeCentavos: e.importeCentavos,
      cambio,
      desglose,
      totalCentavos: aPesos(e.importeCentavos, e.importeMoneda, cambio),
      ivaCentavos: desglose.length
        ? aPesos(iva, e.importeMoneda, cambio)
        : null,
    };
    return (e.fecha >= inicio && e.fecha <= fin) ||
      claves.has(claveDeEgreso(egreso) ?? "")
      ? [egreso]
      : [];
  });
}

export async function calcularCruce(
  db: BaseBancos,
  lineas: LineaArca[],
  desde: Date,
  hasta: Date,
) {
  const [egresos, descartadas] = await Promise.all([
    egresosDelCruce(db, lineas, desde, hasta),
    db.cruceArcaLinea.findMany({
      where: {
        estado: "no_corresponde",
        clave: { in: [...new Set(lineas.map(claveDe))] },
      },
      select: { clave: true },
      distinct: ["clave"],
    }),
  ]);
  const descartadasPorClave = new Set(descartadas.map(({ clave }) => clave));
  const resultado = cruzar(lineas, egresos, descartadasPorClave);
  const inicio = aDia(desde);
  const fin = aDia(hasta);
  const datosDeEgreso = new Map(egresos.map((egreso) => [egreso.id, egreso]));
  return {
    lineas: resultado.lineas,
    soloSistema: resultado.soloSistema.filter(
      ({ egreso }) => egreso.fecha >= inicio && egreso.fecha <= fin,
    ),
    datosDeEgreso,
  };
}

async function ultimoCruce(mes: string) {
  const { prisma } = armado();
  const cruce = await prisma.cruceArca.findFirst({
    where: { mes },
    orderBy: [{ creadoEn: "desc" }, { id: "desc" }],
    include: { lineas: { orderBy: { fila: "asc" } } },
  });
  if (!cruce) return null;
  const resultado = await calcularCruce(
    prisma,
    cruce.lineas.map(lineaGuardada),
    cruce.desde,
    cruce.hasta,
  );
  return { cruce, resultado };
}

export async function leerCruce(mes: string) {
  const ultimo = await ultimoCruce(mes);
  if (!ultimo) return null;
  const {
    cruce: { lineas: guardadas, creadoPor, ...cruce },
    resultado,
  } = ultimo;
  const { prisma } = armado();
  const usuarioId =
    creadoPor && typeof creadoPor === "object" && "usuarioId" in creadoPor
      ? creadoPor.usuarioId
      : null;
  const [autor, proveedores, cuentas] = await Promise.all([
    typeof usuarioId === "string"
      ? prisma.usuario.findUnique({
          where: { id: usuarioId },
          select: { nombre: true, email: true },
        })
      : null,
    prisma.proveedor.findMany({
      where: {
        eliminadoEn: null,
        cuit: { in: [...new Set(guardadas.map(({ cuit }) => cuit))] },
      },
      select: { cuit: true },
    }),
    prisma.cuenta.findMany({
      where: { activa: true, eliminadoEn: null, moneda: "ARS" },
      orderBy: { nombre: "asc" },
      select: { id: true, nombre: true },
    }),
  ]);
  const cuits = new Set(proveedores.map(({ cuit }) => cuit));
  const porFila = new Map(guardadas.map((fila) => [fila.fila, fila]));
  return {
    ...cruce,
    autor: autor?.nombre ?? autor?.email ?? "Sistema",
    cuentas,
    desde: aDia(cruce.desde),
    hasta: aDia(cruce.hasta),
    lineas: resultado.lineas.map((fila) => {
      const guardada = porFila.get(fila.linea.fila);
      if (!guardada)
        throw rechazoDeMensaje("No encontramos la línea del cruce.");
      return {
        ...fila,
        id: guardada.id,
        proveedorNuevo: !cuits.has(fila.linea.cuit),
        estado:
          guardada.estado === "cargado" && fila.estado === "coincide"
            ? ("cargado" as const)
            : fila.estado,
      };
    }),
    soloSistema: resultado.soloSistema,
  };
}

export async function excelSoloSistema(mes: string): Promise<Buffer> {
  const ultimo = await ultimoCruce(mes);
  if (!ultimo) throw rechazoDeMensaje("Subí el Excel de ARCA para este mes.");
  const { cruce, resultado } = ultimo;
  const filas = resultado.soloSistema.flatMap(({ egreso }) => {
    const registrado = resultado.datosDeEgreso.get(egreso.id);
    return registrado ? [filaParaExcelArca(registrado)] : [];
  });
  return crearXlsx([
    {
      nombre: "Comprobantes de Compras",
      columnas: [`Comprobantes de Compras - CUIT ${cruce.cuitReceptor}`],
      filas: [CABECERAS_ARCA, ...filas],
      negritas: [0],
    },
  ]);
}
