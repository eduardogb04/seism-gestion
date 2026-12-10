-- Revierte 20261209200000_gastos_bancarios.
ALTER TABLE "cuentas"
    DROP CONSTRAINT "cuentas_proveedor_id_fkey",
    DROP COLUMN "proveedor_id";
