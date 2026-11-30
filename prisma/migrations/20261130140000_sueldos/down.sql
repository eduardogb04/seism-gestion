-- Reversión de 20261130140000_sueldos (P1, docs/convenciones-base.md).
-- Los egresos que generaron las liquidaciones quedan como egresos comunes.

DROP TABLE "liquidaciones_items";
DROP TABLE "liquidaciones";
DROP TABLE "personal";
