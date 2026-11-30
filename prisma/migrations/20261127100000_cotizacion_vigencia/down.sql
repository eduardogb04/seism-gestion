-- Reversión de 20261127100000_cotizacion_vigencia (P1, docs/convenciones-base.md).
-- Se pierde la vigencia en días de las cotizaciones.

-- AlterTable
ALTER TABLE "cotizaciones" DROP COLUMN "vigencia_dias";
