/**
 * Usuarios (F0-32, R14): la lista blanca desde la pantalla, en Configuración.
 * Quién puede entrar, con qué rol y cuándo entró por última vez. Solo
 * administradores: lo primero que hace es exigirlo (`accesoDeAdministrador`);
 * una persona con otro rol ve `AUT-0003` y ningún dato.
 *
 * El alta (`?nuevo=1`) y la edición (`?editar=<id>`) son ventanas por
 * parámetro de URL, como en los padrones; revocar y reactivar piden
 * confirmación en el lugar. Lo que una acción rechazó vuelve en
 * `?error=<código>` con el texto del catálogo.
 */

import { Pencil, Plus } from "lucide-react";
import { connection } from "next/server.js";
import { formatearISO } from "../../../casos-uso/compartido/para-pantallas.ts";
import { haceCuanto } from "../../../casos-uso/salud/hace-cuanto.ts";
import {
  codigoDeError,
  pantallaDeCodigo,
} from "../../../casos-uso/sesion/errores.ts";
import { ETIQUETAS_ROL } from "../../../casos-uso/usuarios/roles.ts";
import type { UsuarioListado } from "../../../casos-uso/usuarios/usuarios.ts";
import { armado } from "../../../infraestructura/arranque/armado.ts";
import { clasesDeBoton } from "../../_ui/boton.tsx";
import { cn } from "../../_ui/cn.ts";
import { Enlace } from "../../_ui/enlace-next.ts";
import { ErrorEnPantalla } from "../../_ui/error-en-pantalla.tsx";
import { AccionDeFila } from "../../_ui/listado-abm.tsx";
import { Marco } from "../../_ui/marco.tsx";
import { Tarjeta } from "../../_ui/tarjeta.tsx";
import { accesoDeAdministrador } from "../../(auth)/sesion-actual.ts";
import { RevocarOReactivar } from "./revocar-o-reactivar.tsx";
import { VentanaDeAlta, VentanaDeEdicion } from "./ventana-de-usuario.tsx";

const LISTA = "/configuracion/usuarios";

type Props = {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const COLUMNAS =
  "xl:grid-cols-[minmax(0,1fr)_6.5rem_5.5rem_8rem_15rem] xl:items-center";

function Chip({ activo }: { readonly activo: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        activo ? "bg-exito-suave text-exito" : "bg-superficie-3 text-texto-2",
      )}
    >
      {activo ? "Activo" : "Revocado"}
    </span>
  );
}

function Fila({ usuario, ultimoIngreso, haceMs }: UsuarioListado) {
  const { id, email, nombre, rol, estado } = usuario.valor;
  const activo = estado === "activo";
  const quien = nombre ?? email.split("@")[0] ?? email;
  return (
    <li
      data-usuario={email}
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3 xl:grid",
        COLUMNAS,
      )}
    >
      <div className="w-full min-w-0 xl:w-auto">
        <p className="m-0 truncate font-medium">{nombre ?? "Sin nombre"}</p>
        <p className="m-0 truncate text-[13px] text-texto-3">{email}</p>
      </div>
      <p className="m-0 text-texto-2">{ETIQUETAS_ROL[rol]}</p>
      <div>
        <Chip activo={activo} />
      </div>
      <p
        className="m-0 text-[13px] text-texto-2"
        title={
          ultimoIngreso === null
            ? undefined
            : formatearISO(ultimoIngreso).slice(0, 16).replace("T", " ")
        }
      >
        {haceMs === null ? "Nunca entró" : haceCuanto(haceMs)}
      </p>
      <div className="flex flex-wrap items-center gap-1 xl:justify-end">
        <AccionDeFila href={`${LISTA}?editar=${id}`} texto="Editar">
          <Pencil aria-hidden="true" className="size-4" />
        </AccionDeFila>
        <RevocarOReactivar usuarioId={id} nombre={quien} activo={activo} />
      </div>
    </li>
  );
}

export default async function Usuarios({ searchParams }: Props) {
  await connection();
  const acceso = await accesoDeAdministrador();
  if (acceso.tipo === "prohibido") {
    return (
      <Tarjeta>
        <h1>Usuarios</h1>
        <ErrorEnPantalla error={acceso.error} />
      </Tarjeta>
    );
  }
  const { email, rol } = acceso.sesion.usuario;
  const { error, nuevo, editar } = await searchParams;
  let usuarios: readonly UsuarioListado[];
  try {
    usuarios = await armado().usuarios.listar(acceso.actor);
  } catch (fallo) {
    const codigo = codigoDeError(fallo);
    if (codigo === null) {
      throw fallo;
    }
    return (
      <Marco email={email} rol={rol} rutaActual={LISTA}>
        <main>
          <h1>Usuarios</h1>
          <ErrorEnPantalla error={pantallaDeCodigo(codigo)} />
        </main>
      </Marco>
    );
  }
  const aEditar =
    typeof editar === "string"
      ? usuarios.find(({ usuario }) => usuario.valor.id === editar)
      : undefined;
  return (
    <Marco email={email} rol={rol} rutaActual={LISTA}>
      <main className="flex flex-col gap-5">
        <header className="aparece flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="m-0 text-[24px] leading-8 font-semibold tracking-tight">
              Usuarios
            </h1>
            <p className="m-0 mt-1 text-texto-2">
              Quiénes pueden entrar al sistema, con qué rol y cuándo entraron
              por última vez.
            </p>
          </div>
          <Enlace
            href={`${LISTA}?nuevo=1`}
            scroll={false}
            className={clasesDeBoton("primario")}
          >
            <Plus aria-hidden="true" />
            Nuevo usuario
          </Enlace>
        </header>
        {typeof error === "string" ? (
          <ErrorEnPantalla error={pantallaDeCodigo(error)} />
        ) : null}
        <ul className="m-0 list-none divide-y divide-borde rounded-tarjeta border border-borde bg-superficie p-0 shadow-tarjeta">
          <li
            aria-hidden="true"
            className={cn(
              "hidden gap-x-4 px-4 py-2 text-xs font-medium text-texto-3 xl:grid",
              COLUMNAS,
            )}
          >
            <span>Nombre</span>
            <span>Rol</span>
            <span>Estado</span>
            <span>Último ingreso</span>
            <span />
          </li>
          {usuarios.map((fila) => (
            <Fila key={fila.usuario.valor.id} {...fila} />
          ))}
        </ul>
      </main>
      {nuevo === undefined ? null : <VentanaDeAlta rutaAlCerrar={LISTA} />}
      {aEditar === undefined ? null : (
        <VentanaDeEdicion
          // La ventana se vuelve a armar al cambiar de usuario.
          key={aEditar.usuario.valor.id}
          rutaAlCerrar={LISTA}
          usuarioId={aEditar.usuario.valor.id}
          email={aEditar.usuario.valor.email}
          nombre={aEditar.usuario.valor.nombre ?? ""}
          rol={aEditar.usuario.valor.rol}
        />
      )}
    </Marco>
  );
}
