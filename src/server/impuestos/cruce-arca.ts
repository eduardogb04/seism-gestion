import { nombreDeMoneda } from "../../casos-uso/abm/definicion.ts";
import { EGRESOS } from "../../casos-uso/abm/egresos.ts";
import { PROVEEDORES } from "../../casos-uso/abm/proveedores.ts";
import {
  type ArchivoSubido,
  registrarDocumento,
  validarArchivo,
} from "../../casos-uso/documentos/documentos.ts";
import type { Actor } from "../../dominio/compartido/actor.ts";
import { normalizarCuit } from "../../dominio/compartido/cuit.ts";
import {
  CONDICIONES_IVA,
  periodoFiscalDe,
} from "../../dominio/compartido/fiscal.ts";
import {
  crearImporte,
  formatearMonto,
} from "../../dominio/compartido/importe.ts";
import { nombreDelPeriodo } from "../../dominio/gastos-recurrentes/periodos.ts";
import {
  claveDe,
  cruzar,
  deducirDesglose,
  type LineaArca,
  leerArchivoArca,
} from "../../dominio/impuestos/cruce-arca.ts";
import { armado } from "../../infraestructura/arranque/armado.ts";
import {
  actualizado,
  aFecha,
  auditar,
  type BaseBancos,
  bloquearCuentas,
  creado,
  cuentaActiva,
} from "../bancos/comun.ts";
import { leerXlsx } from "../formatos/lector-xlsx.ts";
import { aceptado, rechazoDeMensaje } from "../operaciones/ayudas.ts";
import { calcularCruce, lineaGuardada } from "./lectura-cruce-arca.ts";

export { excelSoloSistema, leerCruce } from "./lectura-cruce-arca.ts";

export async function subirCruce(
  actor: Actor,
  mes: string,
  archivo: ArchivoSubido,
) {
  if (
    !archivo.nombre.toLowerCase().endsWith(".xlsx") ||
    archivo.bytes.length > 10 * 1024 * 1024
  )
    throw rechazoDeMensaje("Elegí un Excel .xlsx de hasta 10 MB.");
  const validado = validarArchivo(archivo);
  if (!validado.ok) throw rechazoDeMensaje(validado.mensaje);
  const filas = leerXlsx(archivo.bytes, ".");
  if (filas === null)
    throw rechazoDeMensaje("No pudimos leer el archivo de ARCA.");
  const { cuitReceptor, lineas, errores } = leerArchivoArca(filas);
  const error = errores[0];
  if (error) throw rechazoDeMensaje(error);
  const fechas = lineas.map(({ fecha }) => fecha).sort();
  const primera = fechas[0];
  const ultima = fechas.at(-1);
  if (!primera || !ultima)
    throw rechazoDeMensaje("El archivo no tiene comprobantes.");
  // Un cruce es de un mes: el elegido arriba en la pantalla. En diciembre se hace el libro de
  // noviembre, así que es fácil subir el archivo con el mes equivocado: se rechaza con aviso.
  const delArchivo = primera.slice(0, 7);
  if (delArchivo !== ultima.slice(0, 7))
    throw rechazoDeMensaje(
      "El Excel trae comprobantes de más de un mes. Bajá de ARCA un solo mes y subilo en ese mes.",
    );
  if (delArchivo !== mes)
    throw rechazoDeMensaje(
      `Este Excel es de ${nombreDelPeriodo(delArchivo)}. Elegí ${nombreDelPeriodo(delArchivo)} arriba y subilo de nuevo.`,
    );
  // El mes entero: un egreso del día 1 o de fin de mes sin pareja en el archivo también tiene
  // que aparecer como «solo en el sistema».
  const [anio, numeroDeMes] = mes.split("-").map(Number);
  const ultimoDia = new Date(
    Date.UTC(anio ?? 0, numeroDeMes ?? 1, 0),
  ).getUTCDate();
  const desde = aFecha(`${mes}-01`);
  const hasta = aFecha(`${mes}-${String(ultimoDia).padStart(2, "0")}`);

  return armado().conRepositorios(async ({ db, repos, adjuntos }) => {
    const configurado = await db.configuracion.findUnique({
      where: { clave: "empresa.cuit" },
    });
    const cuitPropio = normalizarCuit(configurado?.valor ?? "");
    if (cuitPropio && cuitReceptor !== cuitPropio)
      throw rechazoDeMensaje(
        "El CUIT del receptor no coincide con el CUIT de la empresa.",
      );
    const { lineas: resultado } = await calcularCruce(db, lineas, desde, hasta);
    const documentoId = await registrarDocumento(
      actor,
      repos,
      adjuntos,
      validado.archivo,
    );
    const autoria = creado(actor);
    const { id } = await db.cruceArca.create({
      data: {
        ...autoria,
        mes,
        desde,
        hasta,
        nombreArchivo: archivo.nombre,
        documentoId,
        cuitReceptor,
      },
    });
    for (let inicio = 0; inicio < resultado.length; inicio += 1000) {
      await db.cruceArcaLinea.createMany({
        data: resultado
          .slice(inicio, inicio + 1000)
          .map(({ linea, estado, motivo, egreso }) => ({
            ...autoria,
            cruceId: id,
            estado,
            motivo,
            egresoId: egreso?.id ?? null,
            fila: linea.fila,
            clave: claveDe(linea),
            fecha: aFecha(linea.fecha),
            codigoTipo: linea.codigoTipo,
            textoTipo: linea.textoTipo,
            puntoVenta: linea.puntoVenta,
            numero: linea.numero,
            cuit: linea.cuit,
            razonSocial: linea.razonSocial,
            moneda: linea.moneda,
            netoCentavos: linea.netoGravado,
            noGravadoCentavos: linea.noGravado,
            exentoCentavos: linea.exento,
            ivaCentavos: linea.iva,
            totalCentavos: linea.total,
          })),
      });
    }
    await auditar(db, actor, "CruceArca", id, "crear", autoria.creadoEn, {
      despues: { mes, documentoId, cantidad: resultado.length },
    });
    return id;
  });
}

async function bloquearCruces(tx: BaseBancos) {
  // El candado abarca cruces distintos que pueden contener el mismo comprobante.
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(20261209, 1200)`;
}

const detalleDe = (linea: LineaArca) => ({
  tipoComprobante: linea.tipo,
  puntoVenta: linea.puntoVenta,
  numeroComprobanteFiscal: linea.numero,
  periodoFiscal: periodoFiscalDe(linea.fecha),
});

async function exigirClaveLibre(tx: BaseBancos, linea: LineaArca) {
  const existente = await tx.egreso.findFirst({
    where: {
      eliminadoEn: null,
      tipoComprobante: linea.tipo,
      puntoVenta: linea.puntoVenta,
      numeroComprobanteFiscal: linea.numero,
      proveedor: { cuit: linea.cuit },
    },
    select: { id: true },
  });
  if (existente) throw rechazoDeMensaje("Ya está cargado");
}

async function guardarDecision(
  tx: BaseBancos,
  actor: Actor,
  lineaId: string,
  antes: { estado: string; egresoId: string | null; motivo: string | null },
  estado: "cargado" | "coincide" | "difiere" | "no_corresponde",
  egresoId: string | null,
) {
  const autoria = actualizado(actor);
  const despues = { estado, egresoId, motivo: null };
  await tx.cruceArcaLinea.update({
    where: { id: lineaId },
    data: { ...autoria, ...despues },
  });
  await auditar(
    tx,
    actor,
    "CruceArcaLinea",
    lineaId,
    "actualizar",
    autoria.actualizadoEn,
    {
      antes: {
        estado: antes.estado,
        egresoId: antes.egresoId,
        motivo: antes.motivo,
      },
      despues,
    },
  );
}

async function proveedorDe(
  tx: BaseBancos,
  abm: ReturnType<ReturnType<typeof armado>["abmYPagosEn"]>["abm"],
  actor: Actor,
  linea: LineaArca,
) {
  const proveedor = await tx.proveedor.findFirst({
    where: { cuit: linea.cuit, eliminadoEn: null },
    select: { id: true },
  });
  if (proveedor) return proveedor.id;
  if (!normalizarCuit(linea.cuit))
    throw rechazoDeMensaje("El CUIT del proveedor no es válido.");
  const condicionIva = linea.tipo?.endsWith("_a")
    ? CONDICIONES_IVA[0].valor
    : linea.tipo?.endsWith("_c")
      ? CONDICIONES_IVA[1].valor
      : "";
  const { registro } = aceptado(
    await abm.crear(actor, PROVEEDORES, {
      razonSocial: linea.razonSocial,
      cuit: linea.cuit,
      condicionIva,
    }),
  );
  const id = registro.valor.id;
  const autoria = actualizado(actor);
  await tx.proveedor.update({
    where: { id },
    data: { ...autoria, paraRevisar: true },
  });
  await auditar(
    tx,
    actor,
    "Proveedor",
    id,
    "actualizar",
    autoria.actualizadoEn,
    {
      antes: { paraRevisar: false },
      despues: { paraRevisar: true },
    },
  );
  return id;
}

export async function cargarDesdeArca(
  actor: Actor,
  cruceId: string,
  lineaIds: string[],
  cuentaId: string,
) {
  const app = armado();
  return app.prisma.$transaction(
    async (tx) => {
      await bloquearCruces(tx);
      await bloquearCuentas(tx, [cuentaId]);
      const cuenta = await cuentaActiva(tx, cuentaId);
      if (cuenta.moneda !== "ARS")
        throw rechazoDeMensaje("Elegí una cuenta en pesos.");
      const filas = await tx.cruceArcaLinea.findMany({
        where: { cruceId, id: { in: lineaIds } },
        include: {
          cruce: { select: { desde: true, hasta: true, creadoEn: true } },
        },
        orderBy: { fila: "asc" },
      });
      const cruce = filas[0]?.cruce;
      if (!cruce || filas.length !== lineaIds.length)
        throw rechazoDeMensaje("Elegí líneas del mismo cruce, sin repetir.");
      const centro = await tx.centroCosto.findFirst({
        where: {
          nombre: { equals: "General", mode: "insensitive" },
          activo: true,
          eliminadoEn: null,
        },
        select: { id: true },
      });
      if (!centro)
        throw rechazoDeMensaje(
          "Falta el centro de costo General en el catálogo.",
        );
      const resultado = await calcularCruce(
        tx,
        filas.map(lineaGuardada),
        cruce.desde,
        cruce.hasta,
      );
      const porFila = new Map(
        resultado.lineas.map((cruzada) => [cruzada.linea.fila, cruzada]),
      );
      const fechaDelCruce = new Intl.DateTimeFormat("es-AR", {
        timeZone: "America/Argentina/Buenos_Aires",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      }).format(cruce.creadoEn);
      const { abm, pagos } = app.abmYPagosEn(tx);
      for (const fila of filas) {
        const cruzada = porFila.get(fila.fila);
        if (!cruzada)
          throw rechazoDeMensaje("No encontramos la línea del cruce.");
        const { linea } = cruzada;
        await exigirClaveLibre(tx, linea);
        if (fila.estado === "cargado" || cruzada.estado !== "solo_arca")
          throw rechazoDeMensaje(
            cruzada.motivo ?? "Elegí comprobantes que estén solo en ARCA.",
          );
        const desglose = deducirDesglose(linea);
        if (!desglose.ok) throw rechazoDeMensaje(desglose.motivo);
        const proveedorId = await proveedorDe(tx, abm, actor, linea);
        const importe = formatearMonto(crearImporte(linea.total, "ARS"));
        const { registro } = aceptado(
          await abm.crear(actor, EGRESOS, {
            fecha: linea.fecha,
            vencimiento: linea.fecha,
            concepto: "Compra según ARCA",
            importe,
            [nombreDeMoneda("importe")]: "ARS",
            centroCostoId: centro.id,
            proveedorId,
            observaciones: `Cargado desde ARCA (cruce ${fechaDelCruce})`,
          }),
        );
        const id = registro.valor.id;
        const autoria = actualizado(actor);
        const detalle = detalleDe(linea);
        await tx.egreso.update({
          where: { id },
          data: { ...autoria, ...detalle },
        });
        if (desglose.filas.length) {
          await tx.egresoImporte.createMany({
            data: desglose.filas.map(({ centavos, ...datos }) => ({
              ...creado(actor, autoria.actualizadoEn),
              ...datos,
              egresoId: id,
              importeCentavos: centavos,
            })),
          });
        }
        await auditar(
          tx,
          actor,
          "Egreso",
          id,
          "actualizar",
          autoria.actualizadoEn,
          {
            despues: {
              ...detalle,
              desglose: desglose.filas.map(({ concepto, centavos }) => ({
                concepto,
                centavos: centavos.toString(),
              })),
            },
          },
        );
        aceptado(
          await pagos.registrarPago(actor, id, {
            fecha: linea.fecha,
            cuentaId,
            importe,
          }),
        );
        await guardarDecision(tx, actor, fila.id, fila, "cargado", id);
      }
      return { cargados: filas.length };
    },
    { timeout: 30_000 },
  );
}

export async function marcarNoCorresponde(actor: Actor, lineaId: string) {
  return armado().prisma.$transaction(async (tx) => {
    await bloquearCruces(tx);
    const fila = await tx.cruceArcaLinea.findUnique({ where: { id: lineaId } });
    if (!fila || fila.estado === "cargado")
      throw rechazoDeMensaje("La línea no se puede descartar.");
    if (fila.estado !== "no_corresponde")
      await guardarDecision(tx, actor, lineaId, fila, "no_corresponde", null);
    return { lineaId };
  });
}

export async function confirmarPosible(
  actor: Actor,
  lineaId: string,
  egresoId: string,
) {
  return armado().prisma.$transaction(async (tx) => {
    await bloquearCruces(tx);
    const fila = await tx.cruceArcaLinea.findUnique({ where: { id: lineaId } });
    if (!fila || fila.estado === "cargado")
      throw rechazoDeMensaje("La línea no se puede confirmar.");
    await tx.$queryRaw`SELECT 1 FROM egresos WHERE id = ${egresoId}::uuid FOR UPDATE`;
    const egreso = await tx.egreso.findFirst({
      where: { id: egresoId, eliminadoEn: null },
    });
    if (!egreso || egreso.numeroComprobanteFiscal !== null)
      throw rechazoDeMensaje("El egreso no existe o ya tiene número fiscal.");
    const linea = lineaGuardada(fila);
    const {
      lineas: [cruzada],
    } = await calcularCruce(tx, [linea], fila.fecha, fila.fecha);
    const candidato = cruzada?.candidatos.find(({ id }) => id === egresoId);
    if (!candidato)
      throw rechazoDeMensaje(
        "El egreso ya no es candidato para este comprobante.",
      );
    const autoria = actualizado(actor);
    const detalle = detalleDe(linea);
    await tx.egreso.update({
      where: { id: egresoId },
      data: { ...autoria, ...detalle },
    });
    await auditar(
      tx,
      actor,
      "Egreso",
      egresoId,
      "actualizar",
      autoria.actualizadoEn,
      {
        antes: {
          tipoComprobante: egreso.tipoComprobante,
          puntoVenta: egreso.puntoVenta,
          numeroComprobanteFiscal: egreso.numeroComprobanteFiscal,
          periodoFiscal: egreso.periodoFiscal,
        },
        despues: detalle,
      },
    );
    const confirmada = cruzar(
      [linea],
      [
        {
          ...candidato,
          tipo: linea.tipo,
          puntoVenta: linea.puntoVenta,
          numero: linea.numero,
        },
      ],
      new Set(),
    ).lineas[0];
    await guardarDecision(
      tx,
      actor,
      lineaId,
      fila,
      confirmada?.estado === "coincide" ? "coincide" : "difiere",
      egresoId,
    );
    return { lineaId, egresoId };
  });
}
