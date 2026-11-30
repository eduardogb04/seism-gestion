-- Reversión de 20261130130000_gastos_recurrentes (P1, docs/convenciones-base.md).
-- Los egresos ya generados quedan como egresos comunes (se pierde solo el vínculo con su gasto y su período).

-- DropIndex
DROP INDEX "egresos_gasto_recurrente_periodo_unico";

-- DropForeignKey
ALTER TABLE "egresos" DROP CONSTRAINT "egresos_gasto_recurrente_id_fkey";

-- AlterTable
ALTER TABLE "egresos" DROP COLUMN "gasto_recurrente_id", DROP COLUMN "periodo";

-- DropTable (con sus claves foráneas, restricciones y clave primaria)
DROP TABLE "gastos_recurrentes";
