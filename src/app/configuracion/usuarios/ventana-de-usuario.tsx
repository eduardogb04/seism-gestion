/**
 * La ventana de alta y de edición de un usuario (R14), con el mismo
 * formulario de los padrones (`FormularioAbm`): nombre, email y rol en el
 * alta; nombre y rol en la edición (el email es la clave y no se cambia).
 */

import type { CampoAbm } from "../../../casos-uso/abm/definicion.ts";
import { ETIQUETAS_ROL, ROLES } from "../../../casos-uso/usuarios/roles.ts";
import type { Rol } from "../../../puertos/repositorios/usuarios.ts";
import { FormularioAbm } from "../../_ui/formulario-abm.tsx";
import { Ventana } from "../../_ui/ventana.tsx";
import { altaDeUsuario, edicionDeUsuario } from "./acciones.ts";

const NOMBRE: CampoAbm = { tipo: "texto", etiqueta: "Nombre" };
const EMAIL: CampoAbm = { tipo: "texto", etiqueta: "Email de Google" };
const ROL: CampoAbm = {
  tipo: "opcion",
  etiqueta: "Rol",
  opciones: ROLES.map((rol) => ({ valor: rol, etiqueta: ETIQUETAS_ROL[rol] })),
};

const AYUDA_DEL_EMAIL = (
  <p className="m-0 mt-1.5 text-[13px] text-texto-3">
    Tiene que ser el email con el que entra a Google.
  </p>
);

export function VentanaDeAlta({
  rutaAlCerrar,
}: {
  readonly rutaAlCerrar: string;
}) {
  return (
    <Ventana titulo="Nuevo usuario" rutaAlCerrar={rutaAlCerrar}>
      <FormularioAbm
        accion={altaDeUsuario}
        campos={[
          ["nombre", NOMBRE],
          ["email", EMAIL],
          ["rol", ROL],
        ]}
        elegibles={{}}
        inicial={{ escrito: { rol: "operador" }, errores: {} }}
        despuesDe={{ email: AYUDA_DEL_EMAIL }}
        enviar={{ texto: "Dar de alta", variante: "primario" }}
        rutaAlCancelar={rutaAlCerrar}
      />
    </Ventana>
  );
}

export function VentanaDeEdicion({
  rutaAlCerrar,
  usuarioId,
  email,
  nombre,
  rol,
}: {
  readonly rutaAlCerrar: string;
  readonly usuarioId: string;
  readonly email: string;
  readonly nombre: string;
  readonly rol: Rol;
}) {
  return (
    <Ventana titulo="Editar usuario" rutaAlCerrar={rutaAlCerrar}>
      <p className="m-0 mb-4 text-[13px] text-texto-3">{email}</p>
      <FormularioAbm
        accion={edicionDeUsuario.bind(null, usuarioId)}
        campos={[
          ["nombre", NOMBRE],
          ["rol", ROL],
        ]}
        elegibles={{}}
        inicial={{ escrito: { nombre, rol }, errores: {} }}
        enviar={{ texto: "Guardar", variante: "primario" }}
        rutaAlCancelar={rutaAlCerrar}
      />
    </Ventana>
  );
}
