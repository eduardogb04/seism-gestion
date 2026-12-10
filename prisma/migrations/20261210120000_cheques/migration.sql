-- Crear tabla
CREATE TABLE "cheques" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "direccion" TEXT NOT NULL,
    "formato" TEXT NOT NULL,
    "numero" VARCHAR(40) NOT NULL,
    "banco" VARCHAR(80),
    "cuit_librador" VARCHAR(11),
    "fecha_emision" DATE NOT NULL,
    "fecha_pago" DATE NOT NULL,
    "importe_centavos" BIGINT NOT NULL,
    "moneda" TEXT NOT NULL,
    "cobro_id" UUID,
    "pago_id" UUID,
    "deposito_id" UUID,
    "rechazado_en" DATE,
    "motivo_rechazo" TEXT,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_por" JSONB NOT NULL,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
    "actualizado_por" JSONB NOT NULL,
    "eliminado_en" TIMESTAMPTZ(3),
    "eliminado_por" JSONB,

    CONSTRAINT "cheques_pkey" PRIMARY KEY ("id")
);

-- Crear índice
CREATE INDEX "cheques_direccion_fecha_pago_idx" ON "cheques"("direccion", "fecha_pago");

-- Crear índice
CREATE UNIQUE INDEX "cheques_cobro_vigente_unico" ON "cheques"("cobro_id") WHERE (eliminado_en IS NULL AND cobro_id IS NOT NULL);

-- Agregar clave foránea
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_cobro_id_fkey" FOREIGN KEY ("cobro_id") REFERENCES "cobros"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Agregar clave foránea
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_pago_id_fkey" FOREIGN KEY ("pago_id") REFERENCES "pagos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Agregar clave foránea
ALTER TABLE "cheques" ADD CONSTRAINT "cheques_deposito_id_fkey" FOREIGN KEY ("deposito_id") REFERENCES "movimientos_cuenta"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
