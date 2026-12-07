"use client";

/**
 * «Leer con IA» de la ventana de cotización (H1): toma el documento que se
 * eligió arriba, lo prepara en el navegador (páginas a imagen), le pide la
 * lectura al servidor y **solo completa** los campos del formulario y la lista
 * «Hitos propuestos». No guarda nada: la persona edita, destilda o borra lo que
 * quiera y guarda con «Cargar»; ahí se crean los hitos que quedaron tildados.
 * Los hitos viajan en el campo oculto `hitos` (JSON).
 */

import { Plus, ScanText, X } from "lucide-react";
import { useRef, useState } from "react";
import type {
  HitoPropuestoEnPantalla,
  LecturaDeCotizacion,
} from "../../server/ia/leer-cotizacion.ts";
import { Boton } from "../_ui/boton.tsx";
import { leerCotizacionConIa } from "./acciones.ts";
import { prepararDocumento } from "./preparar-documento.ts";
import { marcarDudoso, ponerValor } from "./rellenar.ts";

const PAGINAS = 5;

const CONTROL =
  "h-8 rounded-control border border-borde-control bg-superficie px-2 text-sm text-texto pointer-coarse:h-11";

type Fila = HitoPropuestoEnPantalla & { readonly incluir: boolean };

type Estado =
  | { readonly tipo: "libre" }
  | { readonly tipo: "leyendo" }
  | { readonly tipo: "error"; readonly mensaje: string }
  | { readonly tipo: "listo"; readonly lectura: LecturaDeCotizacion };

const ETIQUETA_DE_CAMPO: Readonly<Record<string, string>> = {
  importe: "el importe",
};

/** Lo que viaja al guardar: solo las filas tildadas y con texto; importe o porcentaje, nunca los dos. */
function paraEnviar(filas: readonly Fila[]) {
  return filas
    .filter(({ incluir, texto }) => incluir && texto.trim() !== "")
    .map(({ texto, cobro, importe, moneda, porcentaje }) => ({
      texto: texto.trim(),
      ...(cobro === "importe"
        ? { importe: importe.trim(), moneda }
        : cobro === "porcentaje"
          ? { porcentaje: porcentaje.trim() }
          : {}),
    }));
}

export function LectorDeCotizacion({
  hitosExistentes,
}: {
  /** Cuántos hitos tiene ya el servicio: si hay, se pregunta si se suman. */
  readonly hitosExistentes: number;
}) {
  const raiz = useRef<HTMLDivElement>(null);
  const [estado, setEstado] = useState<Estado>({ tipo: "libre" });
  const [filas, setFilas] = useState<readonly Fila[]>([]);
  const [agregar, setAgregar] = useState(true);

  const formulario = (): HTMLFormElement | null =>
    raiz.current?.closest("form") ?? null;

  async function leer() {
    const destino = formulario();
    const archivo = destino?.querySelector<HTMLInputElement>(
      'input[type="file"][name="archivo"]',
    )?.files?.[0];
    if (destino === null || archivo === undefined) {
      setEstado({
        tipo: "error",
        mensaje: "Primero elegí el documento de la cotización (arriba).",
      });
      return;
    }
    setEstado({ tipo: "leyendo" });
    try {
      const { imagenes } = await prepararDocumento(archivo, PAGINAS);
      const datos = new FormData();
      imagenes.forEach((imagen, posicion) => {
        datos.append(
          `pagina.${posicion}.archivo`,
          imagen,
          `pagina-${posicion + 1}.jpg`,
        );
      });
      const lectura = await leerCotizacionConIa(datos);
      if (!lectura.ok) {
        setEstado({ tipo: "error", mensaje: lectura.mensaje });
        return;
      }
      for (const [nombre, valor] of Object.entries(lectura.campos)) {
        ponerValor(destino, nombre, valor);
      }
      for (const nombre of lectura.dudosos) {
        marcarDudoso(destino, nombre);
      }
      setFilas(lectura.hitos.map((hito) => ({ ...hito, incluir: true })));
      setEstado({ tipo: "listo", lectura });
    } catch {
      setEstado({
        tipo: "error",
        mensaje:
          "No se pudo leer el archivo. Probá con otro más claro o cargá los datos a mano.",
      });
    }
  }

  function cambiar(lugar: number, cambio: Partial<Fila>) {
    setFilas(
      filas.map((fila, i) => (i === lugar ? { ...fila, ...cambio } : fila)),
    );
  }

  const monedaDelFormulario = () =>
    formulario()?.querySelector<HTMLSelectElement>('[name="importeMoneda"]')
      ?.value ?? "ARS";

  const enviados = agregar ? paraEnviar(filas) : [];
  return (
    <div
      ref={raiz}
      data-lector-de-cotizacion
      className="mt-4 flex flex-col gap-3 rounded-control border border-borde bg-superficie-2 p-3"
    >
      <input type="hidden" name="hitos" value={JSON.stringify(enviados)} />
      <div className="flex flex-wrap items-center gap-2">
        <Boton
          variante="secundario"
          type="button"
          cargando={estado.tipo === "leyendo"}
          onClick={() => void leer()}
        >
          <ScanText aria-hidden="true" />
          {estado.tipo === "leyendo" ? "Leyendo…" : "Leer con IA"}
        </Boton>
        <span className="text-[13px] text-texto-3">
          Completa la fecha, el importe, la vigencia y propone los hitos del
          servicio; vos revisás y cargás.
        </span>
      </div>
      {estado.tipo === "error" ? (
        <p role="alert" className="m-0 text-[13px] text-peligro">
          {estado.mensaje}
        </p>
      ) : null}
      {estado.tipo === "listo" ? (
        <div role="status" className="flex flex-col gap-1 text-[13px]">
          <p className="m-0">
            Listo: completé lo que pude leer. Revisá antes de cargar.
          </p>
          {estado.lectura.avisos.map((aviso) => (
            <p key={aviso} className="m-0 text-aviso">
              {aviso}
            </p>
          ))}
          {estado.lectura.dudosos.length > 0 ? (
            <p className="m-0 text-aviso">
              Mirá con cuidado:{" "}
              {estado.lectura.dudosos
                .map((campo) => ETIQUETA_DE_CAMPO[campo] ?? campo)
                .join(", ")}
              .
            </p>
          ) : null}
          <p className="m-0 text-texto-3">
            Costo de la lectura: USD {estado.lectura.costoUsd}.
          </p>
        </div>
      ) : null}
      {estado.tipo === "listo" || filas.length > 0 ? (
        <div className="flex flex-col gap-2" data-hitos-propuestos>
          <h3 className="m-0 text-sm font-semibold">Hitos propuestos</h3>
          {filas.length === 0 ? (
            <p className="m-0 text-[13px] text-texto-3">
              No se encontraron etapas ni hitos en el documento.
            </p>
          ) : null}
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {filas.map((fila, lugar) => (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: la lista se edita en el lugar y no se reordena
                key={lugar}
                className="flex flex-wrap items-end gap-2 border-b border-borde pb-2 last:border-b-0"
              >
                <input
                  type="checkbox"
                  checked={fila.incluir}
                  onChange={(e) =>
                    cambiar(lugar, { incluir: e.target.checked })
                  }
                  aria-label={`Incluir el hito ${fila.texto}`}
                  className="mb-2 size-[18px] accent-acento pointer-coarse:size-6"
                />
                <label className="grid min-w-[12rem] flex-[1_1_14rem] gap-0.5 text-xs text-texto-3">
                  Hito
                  <input
                    value={fila.texto}
                    maxLength={200}
                    onChange={(e) => cambiar(lugar, { texto: e.target.value })}
                    className={CONTROL}
                  />
                </label>
                <label className="grid gap-0.5 text-xs text-texto-3">
                  Se cobra
                  <select
                    value={fila.cobro}
                    onChange={(e) =>
                      cambiar(lugar, {
                        cobro: e.target.value as Fila["cobro"],
                        moneda:
                          fila.moneda === ""
                            ? monedaDelFormulario()
                            : fila.moneda,
                      })
                    }
                    className={CONTROL}
                  >
                    <option value="">No</option>
                    <option value="importe">Por importe</option>
                    <option value="porcentaje">Por porcentaje</option>
                  </select>
                </label>
                {fila.cobro === "importe" ? (
                  <>
                    <label className="grid gap-0.5 text-xs text-texto-3">
                      Moneda
                      <select
                        value={fila.moneda}
                        onChange={(e) =>
                          cambiar(lugar, { moneda: e.target.value })
                        }
                        className={CONTROL}
                      >
                        <option value="ARS">ARS</option>
                        <option value="USD">USD</option>
                      </select>
                    </label>
                    <label className="grid gap-0.5 text-xs text-texto-3">
                      Importe
                      <input
                        value={fila.importe}
                        inputMode="decimal"
                        onChange={(e) =>
                          cambiar(lugar, { importe: e.target.value })
                        }
                        className={`${CONTROL} cifras w-28`}
                      />
                    </label>
                  </>
                ) : null}
                {fila.cobro === "porcentaje" ? (
                  <label className="grid gap-0.5 text-xs text-texto-3">
                    Porcentaje
                    <input
                      value={fila.porcentaje}
                      inputMode="decimal"
                      onChange={(e) =>
                        cambiar(lugar, { porcentaje: e.target.value })
                      }
                      className={`${CONTROL} cifras w-20`}
                    />
                  </label>
                ) : null}
                <button
                  type="button"
                  onClick={() => setFilas(filas.filter((_, i) => i !== lugar))}
                  aria-label={`Borrar el hito ${fila.texto}`}
                  title="Borrar"
                  className="mb-0.5 grid size-8 cursor-pointer place-items-center rounded-control text-texto-3 hover:bg-superficie hover:text-peligro pointer-coarse:size-11"
                >
                  <X aria-hidden="true" className="size-4" />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() =>
              setFilas([
                ...filas,
                {
                  incluir: true,
                  texto: "",
                  cobro: "",
                  importe: "",
                  moneda: "",
                  porcentaje: "",
                },
              ])
            }
            className="presionable inline-flex w-fit cursor-pointer items-center gap-1 rounded-control px-1.5 py-1 text-[13px] font-medium text-acento hover:bg-superficie pointer-coarse:min-h-11"
          >
            <Plus aria-hidden="true" className="size-3.5" />
            Agregar otro hito
          </button>
          {hitosExistentes > 0 && filas.length > 0 ? (
            <fieldset className="m-0 flex flex-col gap-1 border-0 p-0 text-[13px]">
              <legend className="mb-1 p-0 text-texto-2">
                Este servicio ya tiene {hitosExistentes}{" "}
                {hitosExistentes === 1 ? "hito" : "hitos"}; no se borra ninguno.
              </legend>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="hitos-destino"
                  checked={agregar}
                  onChange={() => setAgregar(true)}
                  className="accent-acento"
                />
                Agregar a los {hitosExistentes} que ya tiene
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="hitos-destino"
                  checked={!agregar}
                  onChange={() => setAgregar(false)}
                  className="accent-acento"
                />
                No agregar hitos
              </label>
            </fieldset>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
