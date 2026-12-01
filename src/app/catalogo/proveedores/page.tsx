import { PROVEEDORES } from "../../../casos-uso/abm/proveedores.ts";
import { formatearCuit } from "../../../casos-uso/compartido/para-pantallas.ts";
import { armado } from "../../../infraestructura/arranque/armado.ts";
import { Boton } from "../../_ui/boton.tsx";
import { sesionExigida } from "../../(auth)/sesion-actual.ts";
import { PaginaListado, type PropsListado } from "../_abm/paginas.tsx";

const ESTILO_SELECTOR =
  "h-9 min-w-0 flex-1 rounded-md border border-borde bg-superficie px-2";

/** «Copiar de un cliente»: un selector que recarga el alta con los datos del cliente elegido. */
function CopiarDeUnCliente({
  clientes,
  elegido,
}: {
  readonly clientes: readonly { id: string; razonSocial: string }[];
  readonly elegido: string;
}) {
  return (
    <form method="get" className="mb-4 flex items-end gap-2">
      <input type="hidden" name="nuevo" value="1" />
      <label className="flex min-w-0 flex-1 flex-col gap-1 text-[13px] text-texto-2">
        Copiar de un cliente
        <select
          name="desdeCliente"
          defaultValue={elegido}
          className={ESTILO_SELECTOR}
        >
          <option value="">Elegí un cliente…</option>
          {clientes.map(({ id, razonSocial }) => (
            <option key={id} value={id}>
              {razonSocial}
            </option>
          ))}
        </select>
      </label>
      <Boton type="submit" variante="secundario">
        Copiar
      </Boton>
    </form>
  );
}

export default async function Proveedores(props: PropsListado) {
  const sesion = await sesionExigida();
  const parametros = await props.searchParams;
  const desde =
    typeof parametros.desdeCliente === "string" ? parametros.desdeCliente : "";
  let preseleccion = {};
  let clientes: readonly { id: string; razonSocial: string }[] = [];
  if (typeof parametros.nuevo === "string") {
    const { prisma } = armado();
    clientes = await prisma.cliente.findMany({
      where: {
        eliminadoEn: null,
        proveedores: { none: { eliminadoEn: null } },
      },
      select: { id: true, razonSocial: true },
      orderBy: { razonSocial: "asc" },
    });
    const cliente = clientes.find(({ id }) => id === desde);
    if (cliente !== undefined) {
      const datos = await prisma.cliente.findUniqueOrThrow({
        where: { id: cliente.id },
        select: { razonSocial: true, nombreCorto: true, cuit: true },
      });
      preseleccion = {
        razonSocial: datos.razonSocial,
        nombreCorto: datos.nombreCorto ?? "",
        cuit: formatearCuit(datos.cuit),
        clienteId: cliente.id,
      };
    }
  }
  return (
    <PaginaListado
      bajada="A quién se le paga. Si también es cliente, las dos fichas quedan enlazadas."
      definicion={PROVEEDORES}
      sesion={sesion}
      preseleccion={preseleccion}
      antesDelAlta={<CopiarDeUnCliente clientes={clientes} elegido={desde} />}
      {...props}
    />
  );
}
