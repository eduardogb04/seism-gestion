-- Revierte cheques. Generado con la diferencia de esquemas de Prisma y revisado contra migration.sql.

-- Quitar clave foránea
ALTER TABLE "cheques" DROP CONSTRAINT "cheques_cobro_id_fkey";

-- Quitar clave foránea
ALTER TABLE "cheques" DROP CONSTRAINT "cheques_pago_id_fkey";

-- Quitar clave foránea
ALTER TABLE "cheques" DROP CONSTRAINT "cheques_deposito_id_fkey";

-- Quitar tabla
DROP TABLE "cheques";
