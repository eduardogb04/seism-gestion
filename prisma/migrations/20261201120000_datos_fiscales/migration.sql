-- Datos fiscales completos en la carga diaria (B1, módulo contable etapa 1).
-- Todo lo agregado es opcional (nulo en lo ya cargado): ningún importe ni saldo existente cambia.

-- AlterTable: facturas (ventas)
ALTER TABLE "facturas" ADD COLUMN     "letra" TEXT,
ADD COLUMN     "punto_venta" INTEGER,
ADD COLUMN     "numero_comprobante" INTEGER,
ADD COLUMN     "cae" TEXT,
ADD COLUMN     "cae_vencimiento" DATE,
ADD COLUMN     "condicion_iva_cliente" TEXT;

-- Letra + punto de venta + número + tipo no se repiten entre las vigentes (solo las que los tienen).
CREATE UNIQUE INDEX "facturas_comprobante_unico" ON "facturas" ("tipo", "letra", "punto_venta", "numero_comprobante") WHERE ("eliminado_en" IS NULL AND "letra" IS NOT NULL);

-- AlterTable: egresos (compras y gastos)
ALTER TABLE "egresos" ADD COLUMN     "tipo_comprobante" TEXT,
ADD COLUMN     "punto_venta" INTEGER,
ADD COLUMN     "numero_comprobante_fiscal" INTEGER,
ADD COLUMN     "periodo_fiscal" TEXT;

-- AlterTable: proveedores
ALTER TABLE "proveedores" ADD COLUMN     "condicion_iva" TEXT;

-- CreateTable: las retenciones de cada cobro
CREATE TABLE "cobros_retenciones" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "cobro_id" UUID NOT NULL,
    "tipo" TEXT NOT NULL,
    "jurisdiccion" TEXT,
    "importe_centavos" BIGINT NOT NULL,
    "certificado_numero" TEXT,
    "fecha" DATE NOT NULL,
    "documento_id" UUID,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_por" JSONB NOT NULL,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
    "actualizado_por" JSONB NOT NULL,
    "eliminado_en" TIMESTAMPTZ(3),
    "eliminado_por" JSONB,

    CONSTRAINT "cobros_retenciones_pkey" PRIMARY KEY ("id")
);

-- CreateTable: el desglose fiscal de cada egreso
CREATE TABLE "egresos_importes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "egreso_id" UUID NOT NULL,
    "concepto" TEXT NOT NULL,
    "jurisdiccion" TEXT,
    "importe_centavos" BIGINT NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_por" JSONB NOT NULL,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
    "actualizado_por" JSONB NOT NULL,
    "eliminado_en" TIMESTAMPTZ(3),
    "eliminado_por" JSONB,

    CONSTRAINT "egresos_importes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cobros_retenciones_cobro_id_idx" ON "cobros_retenciones"("cobro_id");

-- CreateIndex
CREATE INDEX "cobros_retenciones_documento_id_idx" ON "cobros_retenciones"("documento_id");

-- CreateIndex
CREATE INDEX "egresos_importes_egreso_id_idx" ON "egresos_importes"("egreso_id");

-- AddForeignKey
ALTER TABLE "cobros_retenciones" ADD CONSTRAINT "cobros_retenciones_cobro_id_fkey" FOREIGN KEY ("cobro_id") REFERENCES "cobros"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cobros_retenciones" ADD CONSTRAINT "cobros_retenciones_documento_id_fkey" FOREIGN KEY ("documento_id") REFERENCES "documentos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "egresos_importes" ADD CONSTRAINT "egresos_importes_egreso_id_fkey" FOREIGN KEY ("egreso_id") REFERENCES "egresos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
