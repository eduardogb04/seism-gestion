-- Reversión de 20261130150000_usuarios_ultimo_ingreso (P1, docs/convenciones-base.md).

ALTER TABLE "usuarios" DROP COLUMN "ultimo_ingreso";
