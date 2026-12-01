"use client";

import { MessageCircleQuestion } from "lucide-react";
import { Boton } from "../boton.tsx";
import { reportarProblema } from "./reportar.ts";

/** En las pantallas de error: abre «Reportar un problema» con el código ya cargado. */
export function BotonDeError({ codigo }: { readonly codigo?: string }) {
  return (
    <Boton
      variante="secundario"
      type="button"
      onClick={() => void reportarProblema(codigo)}
    >
      <MessageCircleQuestion aria-hidden="true" />
      Contanos qué estabas haciendo
    </Boton>
  );
}
