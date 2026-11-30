/**
 * Los camiones del cliente de un servicio (R11): los que se inspeccionan en
 * este trabajo, con las inspecciones que se le hacen a cada uno. Se agregan
 * (del padrón del cliente o con «+ Nuevo camión» en la misma fila) y se
 * cambian en «Cotizado», «Adjudicado» y «En ejecución»; en las demás etapas se
 * ven y nada más. Sin camiones y sin poder cargar, la sección no se dibuja.
 */

import { armado } from "../../../infraestructura/arranque/armado.ts";
import {
  AgregarEnLinea,
  type CampoEnLinea,
} from "../[id]/_molde/fila-editable.tsx";
import { Seccion } from "../[id]/_molde/panel-de-etapa.tsx";
import {
  cambiarInspeccionesDeCamion,
  cargarCamion,
  quitarCamion,
} from "../[id]/acciones-de-camiones.ts";
import { FilaDeCamion } from "./fila-de-camion.tsx";

const TIPOS_DE_CAMION = [
  { valor: "semi_con_cisterna", texto: "Semi con cisterna" },
  { valor: "chasis", texto: "Chasis" },
  { valor: "otro", texto: "Otro" },
];

const ES_NUEVO = { campo: "camionId", valor: "nuevo" };
const ES_SEMI = { campo: "tipo", valor: "semi_con_cisterna" };

export async function CamionesDelCliente({
  clave,
  servicioId,
  puedeEscribir,
  parametros,
}: {
  /** La clave de la sección en el panel de la etapa, p. ej. `adjudicado.camiones`. */
  readonly clave: string;
  readonly servicioId: string;
  readonly puedeEscribir: boolean;
  readonly parametros: Readonly<Record<string, string | string[] | undefined>>;
}) {
  const { camiones, disponibles, editable } =
    await armado().camionesDelServicio.ver(servicioId);
  const puedeCargar = puedeEscribir && editable;
  if (camiones.length === 0 && !puedeCargar) {
    return null;
  }
  const campos: readonly CampoEnLinea[] = [
    {
      nombre: "camionId",
      etiqueta: "Camión",
      tipo: "opcion",
      requerido: true,
      ancho: 12,
      opciones: [...disponibles, { valor: "nuevo", texto: "+ Nuevo camión" }],
    },
    {
      nombre: "tipo",
      etiqueta: "Tipo",
      tipo: "opcion",
      requerido: true,
      ancho: 9,
      soloSi: ES_NUEVO,
      opciones: TIPOS_DE_CAMION,
    },
    {
      nombre: "patenteTractor",
      etiqueta: "Patente del tractor",
      requerido: true,
      ancho: 8,
      soloSi: ES_NUEVO,
    },
    {
      nombre: "marcaTractor",
      etiqueta: "Marca",
      requerido: true,
      ancho: 7,
      soloSi: ES_NUEVO,
    },
    {
      nombre: "anioTractor",
      etiqueta: "Año",
      requerido: true,
      ancho: 4,
      soloSi: ES_NUEVO,
    },
    {
      nombre: "capacidadLitros",
      etiqueta: "Capacidad (litros)",
      requerido: true,
      ancho: 7,
      soloSi: ES_NUEVO,
    },
    {
      nombre: "patenteCisterna",
      etiqueta: "Patente de la cisterna",
      requerido: true,
      ancho: 8,
      soloSi: [ES_NUEVO, ES_SEMI],
    },
    {
      nombre: "marcaCisterna",
      etiqueta: "Marca de la cisterna",
      requerido: true,
      ancho: 7,
      soloSi: [ES_NUEVO, ES_SEMI],
    },
    {
      nombre: "anioCisterna",
      etiqueta: "Año de la cisterna",
      requerido: true,
      ancho: 4,
      soloSi: [ES_NUEVO, ES_SEMI],
    },
  ];
  return (
    <Seccion
      clave={clave}
      titulo="Camiones del cliente"
      resumen={
        camiones.length === 0
          ? "ninguno"
          : `${camiones.length} ${camiones.length === 1 ? "camión" : "camiones"}`
      }
      parametros={parametros}
    >
      {camiones.length === 0 ? (
        <p className="m-0 text-[13px] text-texto-3">
          Todavía no hay camiones cargados.
        </p>
      ) : (
        <ul className="m-0 list-none p-0" data-camiones-del-cliente>
          {camiones.map((camion) => (
            <FilaDeCamion
              key={camion.id}
              patente={camion.patente}
              cisterna={camion.cisterna}
              inspecciones={camion.inspecciones}
              cambiar={
                puedeCargar
                  ? cambiarInspeccionesDeCamion.bind(
                      null,
                      servicioId,
                      camion.id,
                    )
                  : null
              }
              quitar={
                puedeCargar
                  ? quitarCamion.bind(null, servicioId, camion.id)
                  : null
              }
            />
          ))}
        </ul>
      )}
      {puedeCargar ? (
        <AgregarEnLinea
          texto="Agregar camión"
          inicial={{
            camionId: disponibles[0]?.valor ?? "nuevo",
            tipo: "semi_con_cisterna",
          }}
          campos={campos}
          accion={cargarCamion.bind(null, servicioId)}
        />
      ) : null}
    </Seccion>
  );
}
