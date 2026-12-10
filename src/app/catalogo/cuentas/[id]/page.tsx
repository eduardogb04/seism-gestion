import { notFound } from "next/navigation.js";
import { armado } from "../../../../infraestructura/arranque/armado.ts";
import {
  ID_BANCARIO,
  puedeRegistrar,
} from "../../../../server/bancos/comun.ts";
import {
  conciliacionDeCuenta,
  hoyBancario,
  inicialDe,
  libroDeCuenta,
  registrosBancarios,
} from "../../../../server/bancos/lecturas.ts";
import { periodoDePantalla } from "../../../../server/periodo.ts";
import { clasesDeBoton } from "../../../_ui/boton.tsx";
import { Enlace } from "../../../_ui/enlace-next.ts";
import { FiltroDePeriodo } from "../../../_ui/filtro-de-periodo.tsx";
import { Marco } from "../../../_ui/marco.tsx";
import { Tabla } from "../../../_ui/tabla.tsx";
import { sesionExigida } from "../../../(auth)/sesion-actual.ts";
import type { PropsListado } from "../../_abm/paginas.tsx";
import { Conciliacion } from "./conciliar.tsx";
import { VentanaGastosDelMes } from "./gastos-del-mes.tsx";
import { Abrir, Cifra, diaDePantalla } from "./presentacion.tsx";
import { VentanasDeCuenta } from "./ventanas.tsx";

type Props = PropsListado & {
  readonly params: Promise<{ readonly id: string }>;
};
const CATALOGO = "/catalogo/cuentas";

export default async function CuentaBancaria({ params, searchParams }: Props) {
  const { usuario } = await sesionExigida();
  const [{ id }, parametros] = await Promise.all([params, searchParams]);
  if (!ID_BANCARIO.safeParse(id).success) notFound();
  const prisma = armado().prisma;
  const cuenta = await prisma.cuenta.findFirst({
    where: { id, eliminadoEn: null },
  });
  if (cuenta === null) notFound();
  const periodo = periodoDePantalla(parametros, "este-mes");
  const bancaria = cuenta.tipo === "banco";
  const tab =
    bancaria && parametros.tab === "conciliar" ? "conciliar" : "libro";
  const ruta = `${CATALOGO}/${id}`;
  const consulta = new URLSearchParams({
    tab,
    desde: periodo.periodo.desde,
    hasta: periodo.periodo.hasta,
  });
  const navegar = (pestana: string) =>
    `${ruta}?${new URLSearchParams({ ...Object.fromEntries(consulta), tab: pestana })}`;
  const abrir = (ventana: string, item?: string, pestana = tab) => {
    const q = new URLSearchParams(consulta);
    q.set("tab", pestana);
    q.set("ventana", ventana);
    if (item !== undefined) q.set("item", item);
    return `${ruta}?${q}`;
  };
  const puede = puedeRegistrar(usuario.rol);
  const mes = periodo.periodo.desde;
  const puedeCargarGastos = puede && cuenta.activa && bancaria;
  const unSoloMes = mes === periodo.periodo.hasta;
  const admin = usuario.rol === "administrador";
  const ventana =
    typeof parametros.movimiento === "string"
      ? "ver"
      : typeof parametros.ventana === "string"
        ? parametros.ventana
        : undefined;
  const tipo = !bancaria && ventana === "importar" ? undefined : ventana;
  const item =
    typeof parametros.movimiento === "string"
      ? parametros.movimiento
      : typeof parametros.item === "string"
        ? parametros.item
        : undefined;
  const idsCreados =
    typeof parametros.gastosCreados === "string"
      ? parametros.gastosCreados
          .split(",")
          .slice(0, 2)
          .filter((valor) => ID_BANCARIO.safeParse(valor).success)
      : [];
  const [libro, datos, otras, gastosCreados, movimientos] = await Promise.all([
    tab === "libro" ? libroDeCuenta(id, periodo.rango) : null,
    tab === "conciliar" ? conciliacionDeCuenta(id) : null,
    (tipo === "transferir" || tipo === "transferirLinea") && puede
      ? prisma.cuenta.findMany({
          where: { id: { not: id }, eliminadoEn: null, activa: true },
          orderBy: { nombre: "asc" },
          select: { id: true, nombre: true, moneda: true },
        })
      : [],
    tab === "conciliar" && puedeCargarGastos && idsCreados.length > 0
      ? prisma.egreso.findMany({
          where: {
            id: { in: idsCreados },
            eliminadoEn: null,
            pagos: { some: { cuentaId: id } },
          },
          orderBy: { concepto: "desc" },
          select: { id: true, concepto: true },
        })
      : [],
    (tipo === "ver" || tipo === "anular") &&
    item &&
    ID_BANCARIO.safeParse(item).success
      ? registrosBancarios(prisma, [id], undefined, [`movimiento:${item}`])
      : [],
  ]);
  const resumen = [
    parametros.nuevas,
    parametros.posibles,
    parametros.saltadas,
  ].every((v) => typeof v === "string" && /^\d{1,5}$/.test(v));
  return (
    <Marco email={usuario.email} rol={usuario.rol} rutaActual={CATALOGO}>
      <main className="flex min-w-0 flex-col gap-5">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <Enlace href={CATALOGO} className="text-sm">
              Cuentas
            </Enlace>
            <h1 className="m-0 break-words text-2xl font-semibold">
              {cuenta.nombre}
            </h1>
            <p className="m-0 text-sm text-texto-3">
              {cuenta.moneda} · {cuenta.activa ? "Activa" : "Inactiva"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {puede && cuenta.activa ? (
              <>
                <Abrir href={abrir("transferir")}>Transferir</Abrir>
                <Abrir href={abrir("movimiento")}>Movimiento</Abrir>
              </>
            ) : null}
            {puede && bancaria ? (
              <Abrir href={abrir("importar", undefined, "conciliar")} principal>
                Importar extracto
              </Abrir>
            ) : null}
            {admin ? <Abrir href={abrir("saldo")}>Saldo inicial</Abrir> : null}
          </div>
        </header>
        <nav aria-label="Cuenta" className="flex gap-2">
          <Enlace
            href={navegar("libro")}
            aria-current={tab === "libro" ? "page" : undefined}
            className={clasesDeBoton(
              tab === "libro" ? "secundario" : "fantasma",
            )}
          >
            Libro
          </Enlace>
          {bancaria ? (
            <Enlace
              href={navegar("conciliar")}
              aria-current={tab === "conciliar" ? "page" : undefined}
              className={clasesDeBoton(
                tab === "conciliar" ? "secundario" : "fantasma",
              )}
            >
              Conciliar
            </Enlace>
          ) : null}
        </nav>
        {libro === null ? null : (
          <>
            <FiltroDePeriodo hoy={periodo.hoy} periodo={periodo.periodo} />
            <div className="grid gap-2 text-sm sm:grid-cols-2">
              <p className="m-0">
                Saldo de apertura{" "}
                <strong className="block">
                  <Cifra centavos={libro.apertura} moneda={cuenta.moneda} />
                </strong>
              </p>
              <p className="m-0">
                Saldo de cierre{" "}
                <strong className="block">
                  <Cifra centavos={libro.cierre} moneda={cuenta.moneda} />
                </strong>
              </p>
            </div>
            {libro.filas.length === 0 ? (
              <p className="m-0 text-texto-3">
                No hay movimientos en este período.
              </p>
            ) : (
              <div className="[&_td]:min-w-0 [&_td]:px-2 [&_th]:px-2 md:[&_td]:px-4 md:[&_th]:px-4">
                <Tabla
                  titulo="Libro de cuenta"
                  cabeceras={["Origen", "Importe", "Saldo"]}
                  derecha={[1, 2]}
                  ocultas={[2]}
                >
                  {libro.filas.map((fila) => (
                    <tr key={fila.id}>
                      <td className="wrap-anywhere">
                        <Enlace href={fila.enlace}>{fila.concepto}</Enlace>
                        <span className="block text-xs text-texto-3">
                          {diaDePantalla(fila.fecha)}
                          {fila.cambio ? ` · ${fila.cambio}` : ""}
                        </span>
                        <span className="block text-xs text-texto-3 lg:hidden">
                          Saldo{" "}
                          <Cifra centavos={fila.saldo} moneda={cuenta.moneda} />
                        </span>
                      </td>
                      <td className="text-right">
                        <Cifra
                          centavos={fila.centavos}
                          moneda={cuenta.moneda}
                        />
                      </td>
                      <td className="hidden text-right lg:table-cell">
                        <Cifra centavos={fila.saldo} moneda={cuenta.moneda} />
                      </td>
                    </tr>
                  ))}
                </Tabla>
              </div>
            )}
          </>
        )}
        {datos === null ? null : (
          <>
            {puedeCargarGastos ? (
              <FiltroDePeriodo hoy={periodo.hoy} periodo={periodo.periodo} />
            ) : null}
            {gastosCreados.length > 0 ? (
              <div role="status" className="text-sm text-exito">
                <p className="m-0">
                  Se crearon, pagaron y conciliaron los egresos.
                </p>
                <ul className="m-0 list-disc pl-5">
                  {gastosCreados.map(({ id, concepto }) => (
                    <li key={id}>
                      <Enlace href={`/egresos/${id}`}>{concepto}</Enlace>
                    </li>
                  ))}
                </ul>
              </div>
            ) : parametros.gastosCreados === "" ? (
              <p role="status" className="m-0 text-sm text-texto-3">
                No quedan gastos bancarios pendientes para crear.
              </p>
            ) : null}
            {resumen ? (
              <p role="status" className="m-0 text-sm text-exito">
                {parametros.nuevas} nuevas · {parametros.posibles} posibles
                repetidas · {parametros.saltadas} filas salteadas
              </p>
            ) : null}
            <Conciliacion
              datos={datos}
              cuentaId={id}
              moneda={cuenta.moneda}
              puede={puede}
              gastosDelMes={
                puedeCargarGastos
                  ? unSoloMes
                    ? "disponible"
                    : "elegir-mes"
                  : null
              }
              consulta={String(consulta)}
              abrir={abrir}
            />
          </>
        )}
      </main>
      {tab === "conciliar" &&
      tipo === "gastosDelMes" &&
      puedeCargarGastos &&
      unSoloMes ? (
        <VentanaGastosDelMes
          key={mes}
          cuentaId={id}
          mes={mes}
          consulta={String(consulta)}
        />
      ) : null}
      <VentanasDeCuenta
        key={`${tipo ?? ""}:${item ?? ""}`}
        cuenta={cuenta}
        consulta={String(consulta)}
        tipo={tipo}
        item={item}
        linea={datos?.banco.find((l) => l.id === item)}
        registro={movimientos[0]}
        grupoDisponible={datos?.grupos.some((g) => g.id === item) ?? false}
        otras={otras}
        inicial={inicialDe(cuenta)}
        hoy={hoyBancario()}
        puede={puede}
        admin={admin}
      />
    </Marco>
  );
}
