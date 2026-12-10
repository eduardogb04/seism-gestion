import { armado } from "../../infraestructura/arranque/armado.ts";
import { listarCheques } from "../../server/bancos/cheques.ts";
import { puedeRegistrar } from "../../server/bancos/comun.ts";
import { hoyBancario } from "../../server/bancos/lecturas.ts";
import { clasesDeBoton } from "../_ui/boton.tsx";
import { CLASES_DE_CONTROL } from "../_ui/campo-texto.tsx";
import { Enlace } from "../_ui/enlace-next.ts";
import { Marco } from "../_ui/marco.tsx";
import { sesionExigida } from "../(auth)/sesion-actual.ts";
import { Cifra } from "../catalogo/cuentas/[id]/presentacion.tsx";
import {
  ESTADOS_EMITIDOS,
  ESTADOS_RECIBIDOS,
  NOMBRE_ESTADO,
} from "./estados.ts";
import { TablaCheques } from "./tabla-cheques.tsx";

export default async function Cheques({
  searchParams,
}: {
  readonly searchParams: Promise<{ direccion?: string; estado?: string }>;
}) {
  const { usuario } = await sesionExigida();
  const consulta = await searchParams;
  const direccion = consulta.direccion === "emitido" ? "emitido" : "recibido";
  const recibidos = direccion === "recibido";
  const opciones = recibidos ? ESTADOS_RECIBIDOS : ESTADOS_EMITIDOS;
  const estado = opciones.find((e) => e === consulta.estado);
  const filtro = estado ?? (consulta.estado === "todos" ? "todos" : "abiertos");
  const puede = recibidos && puedeRegistrar(usuario.rol);
  const [{ cheques, totales }, bancos] = await Promise.all([
    listarCheques({ direccion }),
    puede
      ? armado().prisma.cuenta.findMany({
          where: { tipo: "banco", activa: true, eliminadoEn: null },
          select: { id: true, nombre: true, moneda: true },
          orderBy: { nombre: "asc" },
        })
      : [],
  ]);
  const filas = cheques.filter((c) => {
    if (filtro === "todos") return true;
    if (filtro === "abiertos")
      return (
        c.estado === "en_cartera" ||
        c.estado === "depositado" ||
        c.estado === "a_debitar"
      );
    return c.estado === filtro;
  });
  return (
    <Marco email={usuario.email} rol={usuario.rol} rutaActual="/cheques">
      <main className="flex min-w-0 flex-col gap-5">
        <h1 className="m-0 text-2xl font-semibold">Cheques</h1>
        <nav aria-label="Dirección del cheque" className="flex flex-wrap gap-2">
          <Enlace
            href="/cheques"
            aria-current={recibidos ? "page" : undefined}
            className={clasesDeBoton(recibidos ? "secundario" : "fantasma")}
          >
            Recibidos
          </Enlace>
          <Enlace
            href="/cheques?direccion=emitido"
            aria-current={recibidos ? undefined : "page"}
            className={clasesDeBoton(recibidos ? "fantasma" : "secundario")}
          >
            Emitidos
          </Enlace>
        </nav>
        <dl className="m-0 grid grid-cols-2 gap-2 lg:grid-cols-4">
          {totales.map((t) => (
            <div
              key={`${t.estado}:${t.moneda}`}
              className="min-w-0 rounded-tarjeta border border-borde bg-superficie p-3"
            >
              <dt className="text-sm text-texto-3">
                {NOMBRE_ESTADO[t.estado]}
              </dt>
              <dd className="m-0 font-semibold">
                <Cifra centavos={t.importeCentavos} moneda={t.moneda} />
              </dd>
            </div>
          ))}
        </dl>
        <form className="flex flex-wrap items-end gap-2" action="/cheques">
          <input type="hidden" name="direccion" value={direccion} />
          <label className="grid gap-1 text-sm">
            Estado
            <select
              key={filtro}
              name="estado"
              defaultValue={filtro}
              className={CLASES_DE_CONTROL}
            >
              <option value="abiertos">Abiertos</option>
              <option value="todos">Todos</option>
              {opciones.map((e) => (
                <option key={e} value={e}>
                  {NOMBRE_ESTADO[e]}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={clasesDeBoton("secundario")}>
            Filtrar
          </button>
        </form>
        <TablaCheques
          key={`${direccion}:${filtro}`}
          filas={filas}
          puede={puede}
          bancos={bancos}
          hoy={hoyBancario()}
        />
      </main>
    </Marco>
  );
}
