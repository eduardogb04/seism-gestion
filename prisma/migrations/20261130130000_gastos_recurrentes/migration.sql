-- Gastos recurrentes (R12): la tabla de gastos que se repiten y, en egresos, qué gasto y qué período
-- (aaaa-mm) generó cada egreso. Sin datos que migrar: todo es nuevo y las columnas de egresos son opcionales.

-- CreateTable
CREATE TABLE "gastos_recurrentes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "concepto" TEXT NOT NULL,
    "categoria" TEXT NOT NULL,
    "proveedor_id" UUID,
    "centro_costo_id" UUID NOT NULL,
    "servicio_id" UUID,
    "importe_centavos" BIGINT NOT NULL,
    "importe_moneda" TEXT NOT NULL,
    "importe_estimado" BOOLEAN NOT NULL,
    "frecuencia" TEXT NOT NULL,
    "dia_de_vencimiento" INTEGER NOT NULL,
    "desde" DATE NOT NULL,
    "hasta" DATE,
    "activo" BOOLEAN NOT NULL,
    "observaciones" TEXT,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_por" JSONB NOT NULL,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
    "actualizado_por" JSONB NOT NULL,
    "eliminado_en" TIMESTAMPTZ(3),
    "eliminado_por" JSONB,

    CONSTRAINT "gastos_recurrentes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "gastos_recurrentes_importe_positivo" CHECK ("importe_centavos" > 0),
    CONSTRAINT "gastos_recurrentes_dia_valido" CHECK ("dia_de_vencimiento" BETWEEN 1 AND 31),
    CONSTRAINT "gastos_recurrentes_frecuencia_valida" CHECK ("frecuencia" IN ('mensual', 'bimestral', 'trimestral', 'anual')),
    CONSTRAINT "gastos_recurrentes_vigencia_valida" CHECK ("hasta" IS NULL OR "hasta" >= "desde")
);

-- AddForeignKey
ALTER TABLE "gastos_recurrentes" ADD CONSTRAINT "gastos_recurrentes_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "proveedores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "gastos_recurrentes" ADD CONSTRAINT "gastos_recurrentes_centro_costo_id_fkey" FOREIGN KEY ("centro_costo_id") REFERENCES "centros_costo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "gastos_recurrentes" ADD CONSTRAINT "gastos_recurrentes_servicio_id_fkey" FOREIGN KEY ("servicio_id") REFERENCES "servicios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "egresos" ADD COLUMN "gasto_recurrente_id" UUID, ADD COLUMN "periodo" TEXT;

-- AddForeignKey
ALTER TABLE "egresos" ADD CONSTRAINT "egresos_gasto_recurrente_id_fkey" FOREIGN KEY ("gasto_recurrente_id") REFERENCES "gastos_recurrentes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Escrito a mano: Prisma no declara índices parciales. Un egreso vigente por gasto y período.
CREATE UNIQUE INDEX "egresos_gasto_recurrente_periodo_unico" ON "egresos" ("gasto_recurrente_id", "periodo") WHERE ("eliminado_en" IS NULL AND "gasto_recurrente_id" IS NOT NULL);
