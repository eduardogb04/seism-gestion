BEGIN;

CREATE TABLE "obligaciones" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "nombre" TEXT NOT NULL,
  "tipo" TEXT NOT NULL CHECK ("tipo" IN ('iva', 'iibb', 'f931', 'ganancias_anticipo', 'ganancias_ddjj', 'autonomos', 'otra')),
  "periodicidad" TEXT NOT NULL CHECK ("periodicidad" IN ('mensual', 'anual')),
  "dia" INTEGER CHECK ("dia" BETWEEN 1 AND 31),
  "mes_anual" INTEGER CHECK ("mes_anual" BETWEEN 1 AND 12),
  "activa" BOOLEAN NOT NULL DEFAULT true,
  "creado_en" TIMESTAMPTZ(3) NOT NULL,
  "creado_por" JSONB NOT NULL,
  "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
  "actualizado_por" JSONB NOT NULL,
  CONSTRAINT "obligaciones_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "obligaciones_fecha_coherente" CHECK (
    ("periodicidad" = 'mensual' AND "mes_anual" IS NULL)
    OR ("periodicidad" = 'anual' AND ("dia" IS NULL OR "mes_anual" IS NOT NULL))
  )
);

CREATE TABLE "obligaciones_vencimientos" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "obligacion_id" UUID NOT NULL,
  "periodo" TEXT NOT NULL CHECK ("periodo" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  "fecha" DATE NOT NULL,
  "importe_centavos" BIGINT,
  "importe_moneda" TEXT,
  "presentado_en" DATE,
  "presentado_por_id" UUID,
  "acuse_id" UUID,
  "pagado_en" TIMESTAMPTZ(3),
  "egreso_id" UUID,
  "creado_en" TIMESTAMPTZ(3) NOT NULL,
  "creado_por" JSONB NOT NULL,
  "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
  "actualizado_por" JSONB NOT NULL,
  CONSTRAINT "obligaciones_vencimientos_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "obligaciones_vencimientos_obligacion_id_fkey" FOREIGN KEY ("obligacion_id") REFERENCES "obligaciones"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "obligaciones_vencimientos_presentado_por_id_fkey" FOREIGN KEY ("presentado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "obligaciones_vencimientos_acuse_id_fkey" FOREIGN KEY ("acuse_id") REFERENCES "documentos"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "obligaciones_vencimientos_egreso_id_fkey" FOREIGN KEY ("egreso_id") REFERENCES "egresos"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "obligaciones_vencimientos_presentacion_coherente" CHECK (
    ("presentado_en" IS NULL AND "presentado_por_id" IS NULL AND "acuse_id" IS NULL)
    OR ("presentado_en" IS NOT NULL AND "presentado_por_id" IS NOT NULL)
  ),
  CONSTRAINT "obligaciones_vencimientos_pago_coherente" CHECK ("egreso_id" IS NULL OR "pagado_en" IS NOT NULL),
  CONSTRAINT "obligaciones_vencimientos_importe_coherente" CHECK (
    ("importe_centavos" IS NULL AND "importe_moneda" IS NULL)
    OR ("importe_centavos" IS NOT NULL AND "importe_centavos" >= 0 AND "importe_moneda" IS NOT NULL AND "importe_moneda" IN ('ARS', 'USD'))
  )
);
CREATE UNIQUE INDEX "obligaciones_vencimientos_obligacion_id_periodo_key" ON "obligaciones_vencimientos"("obligacion_id", "periodo");
CREATE UNIQUE INDEX "obligaciones_vencimientos_egreso_id_key" ON "obligaciones_vencimientos"("egreso_id");
CREATE INDEX "obligaciones_vencimientos_periodo_idx" ON "obligaciones_vencimientos"("periodo");
CREATE INDEX "obligaciones_vencimientos_fecha_idx" ON "obligaciones_vencimientos"("fecha");

CREATE TABLE "cierres_de_mes" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "periodo" TEXT NOT NULL CHECK ("periodo" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  "cerrado_en" TIMESTAMPTZ(3) NOT NULL,
  "cerrado_por_id" UUID NOT NULL,
  "cantidad_faltantes" INTEGER NOT NULL CHECK ("cantidad_faltantes" >= 0),
  "solo_libros" BOOLEAN NOT NULL,
  "documento_id" UUID NOT NULL,
  "creado_en" TIMESTAMPTZ(3) NOT NULL,
  "creado_por" JSONB NOT NULL,
  "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
  "actualizado_por" JSONB NOT NULL,
  CONSTRAINT "cierres_de_mes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cierres_de_mes_cerrado_por_id_fkey" FOREIGN KEY ("cerrado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "cierres_de_mes_documento_id_fkey" FOREIGN KEY ("documento_id") REFERENCES "documentos"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "cierres_de_mes_documento_id_key" ON "cierres_de_mes"("documento_id");
CREATE INDEX "cierres_de_mes_periodo_cerrado_en_idx" ON "cierres_de_mes"("periodo", "cerrado_en");

COMMIT;
