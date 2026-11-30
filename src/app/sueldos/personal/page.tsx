import { connection } from "next/server.js";
import { PERSONAL } from "../../../casos-uso/abm/personal.ts";
import { ErrorEnPantalla } from "../../_ui/error-en-pantalla.tsx";
import { Tarjeta } from "../../_ui/tarjeta.tsx";
import { accesoDeAdministrador } from "../../(auth)/sesion-actual.ts";
import {
  PaginaListado,
  type PropsListado,
} from "../../catalogo/_abm/paginas.tsx";

export default async function Personal(props: PropsListado) {
  await connection();
  const acceso = await accesoDeAdministrador();
  if (acceso.tipo === "prohibido") {
    return (
      <Tarjeta>
        <h1>Personal</h1>
        <ErrorEnPantalla error={acceso.error} />
      </Tarjeta>
    );
  }
  return (
    <PaginaListado
      bajada="Quiénes cobran sueldo. Solo lo ven administradores. Las liquidaciones están en Sueldos."
      definicion={PERSONAL}
      sesion={acceso.sesion}
      {...props}
    />
  );
}
