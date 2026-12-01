/**
 * Por qué no se pudo entrar (F0-31, R14): el motivo en palabras y el código
 * del catálogo al pie, para avisar si hace falta. Nada del caso concreto: con
 * `AUT-0001` no se dice si el email no existe o fue revocado (así la pantalla
 * no revela quién está en la lista).
 */

import { clasesDeBoton } from "../../../_ui/boton.tsx";
import { cn } from "../../../_ui/cn.ts";
import { PantallaDeIngreso } from "../pantalla-de-ingreso.tsx";

type Props = {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const MOTIVOS: Readonly<Record<string, string>> = {
  "AUT-0001":
    "Tu cuenta de Google no está habilitada en el sistema o tu acceso fue revocado. Pedile a un administrador de SeisM que lo revise.",
  "AUT-0002":
    "Tu sesión venció o el ingreso se interrumpió. Volvé a intentarlo.",
};

const MOTIVO_GENERICO =
  "Algo salió mal al ingresar. Probá de nuevo; si sigue pasando, avisá a un administrador.";

export default async function ErrorDeIngreso({ searchParams }: Props) {
  const { codigo } = await searchParams;
  const pedido = typeof codigo === "string" ? codigo : "";
  const motivo = MOTIVOS[pedido] ?? MOTIVO_GENERICO;
  return (
    <PantallaDeIngreso
      titulo="No pudimos darte acceso"
      bajada={motivo}
      pie={MOTIVOS[pedido] === undefined ? undefined : `Código ${pedido}`}
    >
      <a
        href="/ingresar/iniciar"
        className={cn(
          clasesDeBoton("primario"),
          "h-11 w-full text-[15px] pointer-coarse:h-12",
        )}
      >
        Probar con otra cuenta
      </a>
    </PantallaDeIngreso>
  );
}
