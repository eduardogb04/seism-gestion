-- Reversión de 20261201100000_sacar_es_proveedor (P1, docs/convenciones-base.md).
-- La columna vuelve con false para todos: se pierde el valor que tenía cada cliente.
ALTER TABLE "clientes" ADD COLUMN "es_proveedor" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "clientes" ALTER COLUMN "es_proveedor" DROP DEFAULT;
