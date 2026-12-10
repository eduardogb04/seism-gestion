ALTER TABLE "cuentas"
    ADD COLUMN "proveedor_id" UUID,
    ADD CONSTRAINT "cuentas_proveedor_id_fkey" FOREIGN KEY ("proveedor_id")
        REFERENCES "proveedores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
