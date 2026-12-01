/**
 * La página de entrada (F0-31, R14). Con Google, un botón que empieza el
 * login. Con la identidad falsa, va directo a su pantalla (la lista de emails
 * de prueba), pasando por `iniciar` para que el `state` se guarde igual que
 * con Google.
 */

import { redirect } from "next/navigation.js";
import { connection } from "next/server.js";
import { armado } from "../../../infraestructura/arranque/armado.ts";
import { clasesDeBoton } from "../../_ui/boton.tsx";
import { cn } from "../../_ui/cn.ts";
import { LogoDeGoogle, PantallaDeIngreso } from "./pantalla-de-ingreso.tsx";

export default async function Ingresar() {
  await connection();
  if (armado().pruebas !== null) {
    redirect("/ingresar/iniciar");
  }
  return (
    <PantallaDeIngreso
      titulo="Sistema de gestión"
      bajada="Ingresá con la cuenta de Google que te habilitó un administrador."
      pie="¿No tenés acceso? Pedíselo a un administrador de SeisM."
    >
      <a
        href="/ingresar/iniciar"
        className={cn(
          clasesDeBoton("secundario"),
          "h-11 w-full text-[15px] pointer-coarse:h-12",
        )}
      >
        <LogoDeGoogle />
        Continuar con Google
      </a>
    </PantallaDeIngreso>
  );
}
