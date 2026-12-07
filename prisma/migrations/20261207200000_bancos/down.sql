-- Revierte 20261207200000_bancos.
DROP TRIGGER "movimientos_cuenta_desconciliar_anulacion" ON "movimientos_cuenta";
DROP TRIGGER "cobros_desconciliar_anulacion" ON "cobros";
DROP TRIGGER "pagos_desconciliar_anulacion" ON "pagos";
DROP FUNCTION "desconciliar_registro_anulado"();

DROP TABLE "conciliaciones_vinculos";
DROP TABLE "conciliaciones";
DROP TABLE "extracto_lineas";
DROP TABLE "extracto_lotes";
DROP TABLE "movimientos_cuenta";
ALTER TABLE "cuentas"
    DROP CONSTRAINT "cuentas_saldo_inicial_completo",
    DROP COLUMN "mapeo_extracto",
    DROP COLUMN "saldo_inicial_fecha",
    DROP COLUMN "saldo_inicial_centavos";
