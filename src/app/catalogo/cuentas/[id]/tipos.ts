import type { Mapeo } from "../../../../dominio/bancos/extracto.ts";

export type ComandoBancos =
  | { readonly tipo: "saldo" | "grupo" | "propuestas" }
  | { readonly tipo: "anular" | "desconciliar"; readonly id: string }
  | { readonly tipo: "movimiento"; readonly lineaId?: string }
  | {
      readonly tipo: "linea";
      readonly id: string;
      readonly decision: "otra" | "descartar" | "ignorar";
    };

export type EstadoImportacion = {
  readonly vista: {
    readonly mapeo: Mapeo;
    readonly columnas: readonly string[];
    readonly filas: readonly (readonly string[])[];
  } | null;
  readonly completo: boolean;
  readonly error: string | null;
  readonly elegido: Mapeo | null;
  readonly nombre: string | null;
};
