"use server";

import { redirect } from "next/navigation.js";
import { pantallaDeCodigo } from "../../../../casos-uso/sesion/errores.ts";
import type { Mapeo } from "../../../../dominio/bancos/extracto.ts";
import * as ops from "../../../../server/operaciones/bancos.ts";
import type { ResultadoDeOperacion } from "../../../../server/operaciones/ejecutar.ts";
import type { EstadoFormulario } from "../../../_ui/formulario-abm.tsx";
import {
  ejecutarDesdePantalla,
  soloCamposDe,
} from "../../../_ui/operacion-desde-pantalla.ts";
import { archivoSubidoEn, escritoEn } from "../../_abm/escrito.ts";
import type { ComandoBancos, EstadoImportacion } from "./tipos.ts";

export async function guardarEnCuenta(
  cuentaId: string,
  consulta: string,
  comando: ComandoBancos,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  let resultado: ResultadoDeOperacion<unknown>;
  switch (comando.tipo) {
    case "saldo":
      resultado = await ejecutarDesdePantalla(ops.fijarSaldoInicial, {
        ...soloCamposDe(ops.fijarSaldoInicial.entrada, escrito),
        cuentaId,
      });
      break;
    case "movimiento":
      resultado = await ejecutarDesdePantalla(ops.crearMovimiento, {
        ...Object.fromEntries(
          Object.entries(
            soloCamposDe(ops.crearMovimiento.entrada, escrito),
          ).filter(([, v]) => v !== ""),
        ),
        cuentaId,
        ...(comando.lineaId === undefined ? {} : { lineaId: comando.lineaId }),
      });
      break;
    case "anular":
      resultado = await ejecutarDesdePantalla(ops.darDeBajaMovimiento, {
        cuentaId,
        id: comando.id,
      });
      break;
    case "grupo":
      resultado =
        formulario.get("modo") === "anular"
          ? await ejecutarDesdePantalla(ops.anularLineasEntreSi, {
              cuentaId,
              idsLineas: formulario.getAll("lineas"),
            })
          : await ejecutarDesdePantalla(ops.confirmarGrupo, {
              cuentaId,
              lineas: formulario.getAll("lineas"),
              registros: formulario.getAll("registros"),
            });
      break;
    case "propuestas":
      resultado = await ejecutarDesdePantalla(ops.confirmarPropuestas, {
        cuentaId,
        propuestas: formulario
          .getAll("propuestas")
          .filter((v) => typeof v === "string")
          .map((valor) => {
            const [lineaId, registroId] = valor.split("|");
            return { lineaId, registroId };
          }),
      });
      break;
    case "desconciliar":
      resultado = await ejecutarDesdePantalla(ops.deshacerGrupo, {
        cuentaId,
        id: comando.id,
      });
      break;
    case "linea":
      resultado = await ejecutarDesdePantalla(ops.resolverLinea, {
        cuentaId,
        id: comando.id,
        decision: comando.decision,
        motivo: escrito.motivo ?? "",
      });
      break;
  }
  if (resultado.ok)
    redirect(
      `/catalogo/cuentas/${encodeURIComponent(cuentaId)}?${new URLSearchParams(consulta)}`,
    );
  return resultado.codigo === "ENTRADA"
    ? {
        escrito,
        errores:
          comando.tipo === "grupo" || comando.tipo === "propuestas"
            ? {
                _:
                  Object.values(resultado.errores ?? {})[0] ??
                  resultado.mensaje,
              }
            : (resultado.errores ?? { _: resultado.mensaje }),
      }
    : { escrito, errores: {}, error: pantallaDeCodigo(resultado.codigo) };
}

export async function confirmarGastosDelMes(
  cuentaId: string,
  mes: string,
  consulta: string,
  _previo: EstadoFormulario,
  formulario: FormData,
): Promise<EstadoFormulario> {
  const escrito = escritoEn(formulario);
  const resultado = await ejecutarDesdePantalla(
    ops.crearGastosBancariosDelMes,
    {
      cuentaId,
      mes,
      centroCostoId: escrito.centroCostoId,
      proveedorId: escrito.proveedorId || undefined,
    },
  );
  if (!resultado.ok) {
    return resultado.codigo === "ENTRADA"
      ? { escrito, errores: resultado.errores ?? { _: resultado.mensaje } }
      : { escrito, errores: {}, error: pantallaDeCodigo(resultado.codigo) };
  }
  const destino = new URLSearchParams(consulta);
  destino.set(
    "gastosCreados",
    resultado.valor.egresos.map(({ id }) => id).join(","),
  );
  redirect(`/catalogo/cuentas/${encodeURIComponent(cuentaId)}?${destino}`);
}

function mapeoDe(formulario: FormData): Mapeo {
  const columna = (nombre: string) => {
    const v = formulario.get(nombre);
    return v === null || v === "" ? null : Number(v);
  };
  const decimal = formulario.get("decimal");
  return {
    saltar: columna("saltar") ?? -1,
    decimal: decimal === "." ? "." : ",",
    fecha: columna("fecha") ?? -1,
    descripcion: columna("descripcion") ?? -1,
    importe: columna("importe"),
    debito: columna("debito"),
    credito: columna("credito"),
    saldo: columna("saldo"),
    referencia: columna("referencia"),
  };
}

export async function procesarExtracto(
  cuentaId: string,
  previo: EstadoImportacion,
  formulario: FormData,
): Promise<EstadoImportacion> {
  const accion = formulario.get("accion");
  const archivo = await archivoSubidoEn(formulario);
  const completo = formulario.get("completo") === "on";
  const mapeo = previo.vista ? mapeoDe(formulario) : undefined;
  if (accion === "importar") {
    const resultado = await ejecutarDesdePantalla(
      ops.guardarExtracto,
      { cuentaId, mapeo, completo },
      archivo,
    );
    if (resultado.ok) {
      const consulta = new URLSearchParams({
        tab: "conciliar",
        nuevas: String(resultado.valor.nuevas),
        posibles: String(resultado.valor.posibles),
        saltadas: String(resultado.valor.saltadas),
      });
      redirect(`/catalogo/cuentas/${encodeURIComponent(cuentaId)}?${consulta}`);
    }
    return {
      ...previo,
      completo,
      elegido: mapeo ?? previo.elegido,
      error:
        resultado.errores?._ ??
        Object.values(resultado.errores ?? {})[0] ??
        resultado.mensaje,
    };
  }
  const resultado = await ejecutarDesdePantalla(
    ops.previsualizarExtracto,
    {
      cuentaId,
      ...(accion === "remapear" && mapeo !== undefined ? { mapeo } : {}),
    },
    archivo,
  );
  return resultado.ok
    ? {
        vista: resultado.valor,
        completo,
        error: null,
        elegido: resultado.valor.mapeo,
        nombre: archivo?.nombre ?? null,
      }
    : {
        ...previo,
        completo,
        ...(accion === "nuevo"
          ? { vista: null, elegido: null, nombre: null }
          : { elegido: mapeo ?? previo.elegido }),
        error:
          resultado.errores?._ ??
          Object.values(resultado.errores ?? {})[0] ??
          resultado.mensaje,
      };
}
