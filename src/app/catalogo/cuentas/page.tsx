import { CUENTAS } from "../../../casos-uso/abm/cuentas.ts";
import { saldosHoy } from "../../../server/bancos/lecturas.ts";
import { montoDe } from "../../_plata/importes-escritos.ts";
import { sesionExigida } from "../../(auth)/sesion-actual.ts";
import { PaginaListado, type PropsListado } from "../_abm/paginas.tsx";

export default async function Cuentas(props: PropsListado) {
  const sesion = await sesionExigida();
  return (
    <PaginaListado
      bajada="Las cuentas bancarias y cajas donde entra y sale la plata."
      definicion={CUENTAS}
      sesion={sesion}
      columnaAdicional={{
        titulo: "Saldo hoy",
        valores: async (ids) =>
          Object.fromEntries(
            Object.entries(await saldosHoy(ids)).map(([id, saldo]) => [
              id,
              saldo.centavos === null
                ? "Sin saldo conocido"
                : montoDe(saldo.centavos),
            ]),
          ),
      }}
      {...props}
    />
  );
}
