-- Proveedores separados de clientes (R9). Corre sobre datos reales: cada cliente que hoy figura como
-- proveedor de algún egreso pasa a ser un proveedor vinculado a ese cliente, y los egresos se
-- repuntan. Todo en una sola transacción: si la cuenta de egresos con proveedor no coincide antes y
-- después, aborta y no queda nada.

-- CreateTable
CREATE TABLE "proveedores" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "razon_social" TEXT NOT NULL,
    "nombre_corto" TEXT,
    "cuit" TEXT,
    "rubro" TEXT,
    "contacto" TEXT,
    "email" TEXT,
    "telefono" TEXT,
    "observaciones" TEXT,
    "cliente_id" UUID,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_por" JSONB NOT NULL,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
    "actualizado_por" JSONB NOT NULL,
    "eliminado_en" TIMESTAMPTZ(3),
    "eliminado_por" JSONB,

    CONSTRAINT "proveedores_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "proveedores" ADD CONSTRAINT "proveedores_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Escrito a mano: Prisma no declara índices parciales ni sobre expresiones. Únicos entre los no eliminados.
CREATE UNIQUE INDEX "proveedores_razon_social_unico" ON "proveedores" (lower("razon_social")) WHERE ("eliminado_en" IS NULL);
CREATE UNIQUE INDEX "proveedores_cuit_unico" ON "proveedores" (lower("cuit")) WHERE ("eliminado_en" IS NULL AND "cuit" IS NOT NULL);
CREATE UNIQUE INDEX "proveedores_cliente_id_unico" ON "proveedores" ("cliente_id") WHERE ("eliminado_en" IS NULL AND "cliente_id" IS NOT NULL);

-- Datos: un proveedor por cada cliente distinto usado como proveedor, y los egresos apuntando a él.
ALTER TABLE "egresos" DROP CONSTRAINT "egresos_proveedor_id_fkey";

DO $$
DECLARE
  antes BIGINT;
  despues BIGINT;
  sin_mapear BIGINT;
BEGIN
  SELECT count(*) INTO antes FROM "egresos" WHERE "proveedor_id" IS NOT NULL;

  INSERT INTO "proveedores" ("id", "razon_social", "nombre_corto", "cuit", "cliente_id",
    "creado_en", "creado_por", "actualizado_en", "actualizado_por", "eliminado_en", "eliminado_por")
  SELECT gen_random_uuid(), c."razon_social", c."nombre_corto", c."cuit", c."id",
    now(), '{"tipo": "sistema", "proceso": "migracion-proveedores"}'::jsonb,
    now(), '{"tipo": "sistema", "proceso": "migracion-proveedores"}'::jsonb,
    c."eliminado_en", c."eliminado_por"
  FROM "clientes" c
  WHERE c."id" IN (SELECT "proveedor_id" FROM "egresos" WHERE "proveedor_id" IS NOT NULL);

  UPDATE "egresos" e
  SET "proveedor_id" = p."id"
  FROM "proveedores" p
  WHERE p."cliente_id" = e."proveedor_id";

  SELECT count(*) INTO despues FROM "egresos" WHERE "proveedor_id" IS NOT NULL;
  SELECT count(*) INTO sin_mapear FROM "egresos" e
    WHERE e."proveedor_id" IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM "proveedores" p WHERE p."id" = e."proveedor_id");
  IF antes <> despues OR sin_mapear <> 0 THEN
    RAISE EXCEPTION 'R9: egresos con proveedor antes=%, despues=%, sin mapear=%', antes, despues, sin_mapear;
  END IF;
END $$;

ALTER TABLE "egresos" ADD CONSTRAINT "egresos_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "proveedores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
