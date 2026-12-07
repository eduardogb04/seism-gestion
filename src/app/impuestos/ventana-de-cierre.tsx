import { prepararCierre } from "../../server/cierre-de-mes.ts";
import type { ImpuestosDelMes } from "../../server/impuestos.ts";
import { Enlace } from "../_ui/enlace-next.ts";
import { FormularioAbm } from "../_ui/formulario-abm.tsx";
import { Ventana } from "../_ui/ventana.tsx";
import { confirmarCierre } from "./acciones.ts";
import { rutaDe } from "./ruta.ts";

export async function VentanaDeCierre({
  datos,
  ver,
}: {
  readonly datos: ImpuestosDelMes;
  readonly ver: Parameters<typeof rutaDe>[1];
}) {
  const { faltantes, soloLibros } = await prepararCierre(datos);
  const ruta = rutaDe(datos.mes, ver);
  const hayFaltantes = faltantes.length > 0;
  return (
    <Ventana titulo={`Cerrar mes · ${datos.mes}`} rutaAlCerrar={ruta}>
      <FormularioAbm
        accion={confirmarCierre.bind(null, datos.mes, ver, hayFaltantes)}
        campos={[]}
        elegibles={{}}
        inicial={{ escrito: {}, errores: {} }}
        rutaAlCancelar={ruta}
        enviar={{
          texto: hayFaltantes ? "Cerrar con faltantes" : "Cerrar mes",
          variante: "primario",
        }}
      >
        <section className="flex flex-col gap-2">
          {hayFaltantes ? (
            <>
              <h3 className="m-0 text-base font-semibold">
                Faltantes ({faltantes.length})
              </h3>
              <ul className="m-0 list-none divide-y divide-borde p-0 text-sm">
                {faltantes.map(({ motivo, texto, enlace, referencia }) => (
                  <li
                    key={`${motivo}-${referencia ?? enlace}`}
                    className="flex flex-col gap-1 py-2"
                  >
                    <Enlace href={enlace}>{texto}</Enlace>
                    <span className="text-texto-3">{motivo}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="m-0 text-sm">No hay faltantes para este mes.</p>
          )}
          {soloLibros ? (
            <p className="m-0 rounded-control bg-aviso-suave p-3 text-sm">
              Los adjuntos superan 200 MB. El ZIP incluirá los libros, el
              resumen y una lista con enlaces a los comprobantes.
            </p>
          ) : null}
          <p className="m-0 text-sm text-texto-3">
            Se guarda un paquete para el contador en Documentos. Podés seguir
            editando los datos del mes.
          </p>
        </section>
      </FormularioAbm>
    </Ventana>
  );
}
