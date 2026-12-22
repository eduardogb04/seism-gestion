import type { CamposAbm } from "../../../../casos-uso/abm/definicion.ts";
import { hoyISO } from "../../../../casos-uso/compartido/hoy.ts";
import { armado } from "../../../../infraestructura/arranque/armado.ts";
import { ID_FISCAL } from "../../../../server/obligaciones.ts";
import { clasesDeBoton } from "../../../_ui/boton.tsx";
import { Enlace } from "../../../_ui/enlace-next.ts";
import { ErrorEnPantalla } from "../../../_ui/error-en-pantalla.tsx";
import { FormularioAbm } from "../../../_ui/formulario-abm.tsx";
import { Marco } from "../../../_ui/marco.tsx";
import { Tabla } from "../../../_ui/tabla.tsx";
import { Tarjeta } from "../../../_ui/tarjeta.tsx";
import { Ventana } from "../../../_ui/ventana.tsx";
import { accesoDeAdministrador } from "../../../(auth)/sesion-actual.ts";
import { generarAnio, guardarPadron } from "./acciones.ts";

const RUTA = "/configuracion/impuestos/obligaciones";

const TIPOS = {
  iva: "IVA",
  iibb: "Ingresos Brutos",
  f931: "F.931 cargas sociales",
  ganancias_anticipo: "Anticipo de Ganancias",
  ganancias_ddjj: "Ganancias DDJJ",
  autonomos: "Autónomos",
  otra: "Otra",
};

const campos: CamposAbm = [
  ["nombre", { tipo: "texto", etiqueta: "Nombre" }],
  [
    "tipo",
    {
      tipo: "opcion",
      etiqueta: "Tipo",
      opciones: Object.entries(TIPOS).map(([valor, etiqueta]) => ({
        valor,
        etiqueta,
      })),
    },
  ],
  [
    "periodicidad",
    {
      tipo: "opcion",
      etiqueta: "Periodicidad",
      opciones: [
        { valor: "mensual", etiqueta: "Mensual" },
        { valor: "anual", etiqueta: "Anual" },
      ],
    },
  ],
  [
    "dia",
    {
      tipo: "numero",
      etiqueta: "Día de vencimiento por defecto",
      decimales: 0,
      opcional: true,
    },
  ],
  [
    "mesAnual",
    {
      tipo: "numero",
      etiqueta: "Mes de vencimiento anual (1 a 12)",
      decimales: 0,
      opcional: true,
    },
  ],
  [
    "activa",
    {
      tipo: "opcion",
      etiqueta: "Activa",
      opciones: [
        { valor: "si", etiqueta: "Sí" },
        { valor: "no", etiqueta: "No" },
      ],
    },
  ],
];

export default async function PadronDeObligaciones({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const acceso = await accesoDeAdministrador();
  if (acceso.tipo === "prohibido")
    return (
      <Tarjeta>
        <ErrorEnPantalla error={acceso.error} />
      </Tarjeta>
    );

  const p = await searchParams;
  const { email, rol } = acceso.sesion.usuario;
  const obligaciones = await armado().prisma.obligacion.findMany({
    orderBy: { nombre: "asc" },
  });
  const id = ID_FISCAL.safeParse(p.editar);
  const editada = id.success
    ? obligaciones.find((o) => o.id === id.data)
    : undefined;
  const anio = Number(hoyISO().slice(0, 4));
  const abierto = editada !== undefined || p.nueva === "1";
  const inicial =
    editada === undefined
      ? {
          nombre: "",
          tipo: "iva",
          periodicidad: "mensual",
          dia: "",
          mesAnual: "",
          activa: "si",
        }
      : {
          nombre: editada.nombre,
          tipo: editada.tipo,
          periodicidad: editada.periodicidad,
          dia: editada.dia?.toString() ?? "",
          mesAnual: editada.mesAnual?.toString() ?? "",
          activa: editada.activa ? "si" : "no",
        };
  return (
    <Marco email={email} rol={rol} rutaActual="/configuracion/impuestos">
      <main className="flex flex-col gap-5">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Enlace href="/configuracion/impuestos">
              Configuración de Impuestos
            </Enlace>
            <h1 className="m-0 mt-2 text-2xl font-semibold">Obligaciones</h1>
            <p className="m-0 mt-2 text-sm text-texto-3">
              Cargá el día según el cronograma de ARCA para CUIT terminado en 7.
              Si queda vacío, la obligación no genera vencimientos.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Enlace
              href={`/impuestos/obligaciones?anio=${anio}`}
              className={clasesDeBoton("fantasma")}
            >
              Ver vencimientos
            </Enlace>
            <Enlace
              href={`${RUTA}?generar=1`}
              scroll={false}
              className={clasesDeBoton("secundario")}
            >
              Generar los próximos 12 meses
            </Enlace>
            <Enlace
              href={`${RUTA}?nueva=1`}
              scroll={false}
              className={clasesDeBoton("primario")}
            >
              Nueva obligación
            </Enlace>
          </div>
        </header>
        {obligaciones.length === 0 ? (
          <p className="text-texto-3">
            Todavía no hay obligaciones en el padrón.
          </p>
        ) : (
          <Tabla
            cabeceras={[
              "Obligación",
              "Periodicidad",
              "Vencimiento por defecto",
              "Estado",
            ]}
            titulo="Padrón de obligaciones fiscales"
          >
            {obligaciones.map((o) => (
              <tr key={o.id}>
                <td>
                  <Enlace href={`${RUTA}?editar=${o.id}`} scroll={false}>
                    {o.nombre}
                  </Enlace>
                </td>
                <td>{o.periodicidad === "anual" ? "Anual" : "Mensual"}</td>
                <td className="text-texto-3">
                  {o.dia === null
                    ? "Sin fecha"
                    : o.periodicidad === "anual"
                      ? `${o.dia}/${o.mesAnual}`
                      : `Día ${o.dia} del mes siguiente`}
                </td>
                <td>{o.activa ? "Activa" : "Inactiva"}</td>
              </tr>
            ))}
          </Tabla>
        )}
      </main>
      {abierto ? (
        <Ventana
          titulo={
            editada === undefined ? "Nueva obligación" : "Editar obligación"
          }
          rutaAlCerrar={RUTA}
        >
          <FormularioAbm
            accion={guardarPadron.bind(null, editada?.id ?? null)}
            campos={campos}
            elegibles={{}}
            inicial={{ escrito: inicial, errores: {} }}
            rutaAlCancelar={RUTA}
            enviar={{ texto: "Guardar", variante: "primario" }}
          />
        </Ventana>
      ) : p.generar === "1" ? (
        <Ventana titulo="Generar los próximos 12 meses" rutaAlCerrar={RUTA}>
          <FormularioAbm
            accion={generarAnio.bind(null, anio)}
            campos={[]}
            elegibles={{}}
            inicial={{ escrito: {}, errores: {} }}
            rutaAlCancelar={RUTA}
            enviar={{ texto: "Generar vencimientos", variante: "primario" }}
          >
            <p className="text-sm text-texto-3">
              Se generan los vencimientos de los próximos 12 meses para las
              obligaciones activas con fecha configurada. Los que ya pasaron no
              se crean, y los que ya existen no se repiten.
            </p>
          </FormularioAbm>
        </Ventana>
      ) : null}
    </Marco>
  );
}
