-- Último ingreso de cada usuario (R14): las sesiones se borran al cerrarlas, así que la fecha
-- del último ingreso se guarda en el usuario. Columna nueva y opcional: sin datos que migrar.

-- AlterTable
ALTER TABLE "usuarios" ADD COLUMN "ultimo_ingreso" TIMESTAMPTZ(3);
