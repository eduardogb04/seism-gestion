"use client";

import { Boton } from "../../_ui/boton.tsx";
import { Confirmar } from "../../servicios/[id]/_molde/confirmar.tsx";
import { desconectarIa } from "./acciones.ts";

export function Desconectar({
  usuarioId,
  clienteId,
  nombre,
}: {
  readonly usuarioId: string;
  readonly clienteId: string;
  readonly nombre: string;
}) {
  return (
    <Confirmar
      titulo={`¿Desconectar ${nombre}?`}
      texto="Deja de tener acceso ya mismo. Para volver a usarla hay que conectarla de nuevo."
      textoDeAccion="Desconectar"
      accion={desconectarIa.bind(null, usuarioId, clienteId)}
    >
      {(abrir) => (
        <Boton variante="discreto" type="button" onClick={abrir}>
          Desconectar
        </Boton>
      )}
    </Confirmar>
  );
}
