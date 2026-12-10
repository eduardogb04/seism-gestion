import type { DatosCheque } from "../../dominio/bancos/cheques.ts";
import type { Actor } from "../../dominio/compartido/actor.ts";

export type ChequeNuevo = DatosCheque & {
  readonly direccion: "recibido" | "emitido";
  readonly importeCentavos: bigint;
  readonly moneda: string;
  readonly cobroId?: string;
  readonly pagoId?: string;
};

export interface RepositorioCheques {
  crear(actor: Actor, datos: ChequeNuevo): Promise<void>;
  paraEndosar(
    id: string,
    cuentaId: string,
  ): Promise<{ importeCentavos: bigint; moneda: string } | null>;
  endosar(actor: Actor, id: string, pagoId: string): Promise<void>;
  bajaPorCobro(actor: Actor, cobroId: string): Promise<boolean>;
}
