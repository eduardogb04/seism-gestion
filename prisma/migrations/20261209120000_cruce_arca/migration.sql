-- Archivos de Mis Comprobantes Recibidos y decisiones del cruce.
BEGIN;

CREATE TABLE "cruces_arca" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "mes" TEXT NOT NULL,
    "desde" DATE NOT NULL,
    "hasta" DATE NOT NULL,
    "nombre_archivo" TEXT NOT NULL,
    "documento_id" UUID NOT NULL,
    "cuit_receptor" TEXT NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_por" JSONB NOT NULL,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
    "actualizado_por" JSONB NOT NULL,
    CONSTRAINT "cruces_arca_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cruces_arca_documento_id_fkey"
        FOREIGN KEY ("documento_id") REFERENCES "documentos" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "cruces_arca_lineas" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "cruce_id" UUID NOT NULL,
    "fila" INTEGER NOT NULL,
    "clave" TEXT NOT NULL,
    "fecha" DATE NOT NULL,
    "codigo_tipo" TEXT NOT NULL,
    "texto_tipo" TEXT NOT NULL,
    "punto_venta" INTEGER NOT NULL,
    "numero" INTEGER NOT NULL,
    "cuit" TEXT NOT NULL,
    "razon_social" TEXT NOT NULL,
    "moneda" TEXT NOT NULL,
    "neto_centavos" BIGINT NOT NULL,
    "no_gravado_centavos" BIGINT NOT NULL,
    "exento_centavos" BIGINT NOT NULL,
    "iva_centavos" BIGINT NOT NULL,
    "total_centavos" BIGINT NOT NULL,
    "estado" TEXT NOT NULL,
    "motivo" TEXT,
    "egreso_id" UUID,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_por" JSONB NOT NULL,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
    "actualizado_por" JSONB NOT NULL,
    CONSTRAINT "cruces_arca_lineas_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cruces_arca_lineas_cruce_id_fkey"
        FOREIGN KEY ("cruce_id") REFERENCES "cruces_arca" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "cruces_arca_lineas_egreso_id_fkey"
        FOREIGN KEY ("egreso_id") REFERENCES "egresos" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "cruces_arca_mes_creado_en_idx" ON "cruces_arca" ("mes", "creado_en");
CREATE UNIQUE INDEX "cruces_arca_lineas_cruce_id_fila_key" ON "cruces_arca_lineas" ("cruce_id", "fila");
CREATE INDEX "cruces_arca_lineas_clave_idx" ON "cruces_arca_lineas" ("clave");

COMMIT;
