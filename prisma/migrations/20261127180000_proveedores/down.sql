-- Reversión de 20261127180000_proveedores (P1, docs/convenciones-base.md).
-- Los egresos vuelven a apuntar al cliente vinculado de su proveedor. Falla (y no cambia nada) si algún
-- egreso tiene un proveedor sin cliente vinculado: no hay a qué cliente volver; vinculalo o quitalo antes.
ALTER TABLE "egresos" DROP CONSTRAINT "egresos_proveedor_id_fkey";

DO $$
DECLARE
  sin_cliente BIGINT;
BEGIN
  SELECT count(*) INTO sin_cliente FROM "egresos" e JOIN "proveedores" p ON p."id" = e."proveedor_id"
    WHERE p."cliente_id" IS NULL;
  IF sin_cliente <> 0 THEN
    RAISE EXCEPTION 'R9 (down): % egresos tienen un proveedor sin cliente vinculado', sin_cliente;
  END IF;
  UPDATE "egresos" e SET "proveedor_id" = p."cliente_id" FROM "proveedores" p WHERE p."id" = e."proveedor_id";
END $$;

ALTER TABLE "egresos" ADD CONSTRAINT "egresos_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- DropForeignKey
ALTER TABLE "proveedores" DROP CONSTRAINT "proveedores_cliente_id_fkey";

-- DropTable (con su clave primaria y los índices escritos a mano)
DROP TABLE "proveedores";
