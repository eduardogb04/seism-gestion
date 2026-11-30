"use client";

/**
 * «Revocar acceso» y «Reactivar» de una fila de usuarios: piden confirmación en
 * el lugar (`Confirmar`) y recién después llaman a la acción de servidor.
 */

import { Boton } from "../../_ui/boton.tsx";
import { Confirmar } from "../../servicios/[id]/_molde/confirmar.tsx";
import {
  cerrarSesionesDeUsuario,
  reactivarUsuario,
  revocarUsuario,
} from "./acciones.ts";

export function RevocarOReactivar({
  usuarioId,
  nombre,
  activo,
}: {
  readonly usuarioId: string;
  readonly nombre: string;
  readonly activo: boolean;
}) {
  if (activo) {
    return (
      <>
        <Confirmar
          titulo={`¿Cerrar las sesiones de ${nombre}?`}
          texto="Tiene que volver a entrar con su cuenta de Google. No pierde el acceso."
          textoDeAccion="Cerrar sesiones"
          accion={cerrarSesionesDeUsuario.bind(null, usuarioId)}
        >
          {(abrir) => (
            <Boton variante="fantasma" type="button" onClick={abrir}>
              Cerrar sus sesiones
            </Boton>
          )}
        </Confirmar>
        <Confirmar
          titulo={`¿Revocar el acceso de ${nombre}?`}
          texto="Cierra sus sesiones y no puede volver a entrar."
          textoDeAccion="Revocar acceso"
          accion={revocarUsuario.bind(null, usuarioId)}
        >
          {(abrir) => (
            <Boton variante="discreto" type="button" onClick={abrir}>
              Revocar acceso
            </Boton>
          )}
        </Confirmar>
      </>
    );
  }
  return (
    <Confirmar
      titulo={`¿Reactivar a ${nombre}?`}
      texto="Vuelve a poder entrar con su cuenta de Google."
      textoDeAccion="Reactivar"
      peligro={false}
      accion={reactivarUsuario.bind(null, usuarioId)}
    >
      {(abrir) => (
        <Boton variante="secundario" type="button" onClick={abrir}>
          Reactivar
        </Boton>
      )}
    </Confirmar>
  );
}
