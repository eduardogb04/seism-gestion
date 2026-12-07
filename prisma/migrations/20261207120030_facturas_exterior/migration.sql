-- B3: facturas del exterior (importación de servicios).
ALTER TABLE "proveedores" ADD COLUMN "del_exterior" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "egresos_exterior" (
    "egreso_id" UUID NOT NULL,
    "pais" TEXT,
    "cuit_pais" TEXT,
    "nif" TEXT,
    "iva_forma" TEXT,
    "iva_fecha" DATE,
    "iva_importe_centavos" BIGINT,
    "iva_cuit_entidad" TEXT,
    "iva_referencia" TEXT,
    "credito_centavos" BIGINT,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
    "actualizado_por" JSONB NOT NULL,

    CONSTRAINT "egresos_exterior_pkey" PRIMARY KEY ("egreso_id")
);

ALTER TABLE "egresos_exterior" ADD CONSTRAINT "egresos_exterior_egreso_id_fkey" FOREIGN KEY ("egreso_id") REFERENCES "egresos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
