-- Sueldos (R13): padrón de personal y liquidaciones mensuales (neto por persona + cargas del mes).
-- Todo es nuevo: sin datos que migrar.

-- CreateTable
CREATE TABLE "personal" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "nombre" TEXT NOT NULL,
    "cuil" TEXT,
    "puesto" TEXT,
    "fecha_ingreso" DATE,
    "modalidad" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL,
    "observaciones" TEXT,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_por" JSONB NOT NULL,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
    "actualizado_por" JSONB NOT NULL,
    "eliminado_en" TIMESTAMPTZ(3),
    "eliminado_por" JSONB,

    CONSTRAINT "personal_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "personal_modalidad_valida" CHECK ("modalidad" IN ('relacion_de_dependencia', 'monotributo', 'eventual'))
);

CREATE TABLE "liquidaciones" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "periodo" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "cargas_centavos" BIGINT,
    "vencimiento_cargas" DATE,
    "fecha_pago" DATE,
    "estado" TEXT NOT NULL,
    "egreso_sueldos_id" UUID,
    "egreso_cargas_id" UUID,
    "observaciones" TEXT,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_por" JSONB NOT NULL,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
    "actualizado_por" JSONB NOT NULL,
    "eliminado_en" TIMESTAMPTZ(3),
    "eliminado_por" JSONB,

    CONSTRAINT "liquidaciones_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "liquidaciones_tipo_valido" CHECK ("tipo" IN ('mensual', 'sac')),
    CONSTRAINT "liquidaciones_estado_valido" CHECK ("estado" IN ('borrador', 'registrada')),
    CONSTRAINT "liquidaciones_periodo_valido" CHECK ("periodo" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    CONSTRAINT "liquidaciones_cargas_no_negativas" CHECK ("cargas_centavos" IS NULL OR "cargas_centavos" >= 0)
);

CREATE TABLE "liquidaciones_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "liquidacion_id" UUID NOT NULL,
    "personal_id" UUID NOT NULL,
    "neto_centavos" BIGINT NOT NULL,
    "observaciones" TEXT,

    CONSTRAINT "liquidaciones_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "liquidaciones_items_neto_no_negativo" CHECK ("neto_centavos" >= 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "liquidaciones_items_liquidacion_id_personal_id_key" ON "liquidaciones_items"("liquidacion_id", "personal_id");

-- AddForeignKey
ALTER TABLE "liquidaciones" ADD CONSTRAINT "liquidaciones_egreso_sueldos_id_fkey" FOREIGN KEY ("egreso_sueldos_id") REFERENCES "egresos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "liquidaciones" ADD CONSTRAINT "liquidaciones_egreso_cargas_id_fkey" FOREIGN KEY ("egreso_cargas_id") REFERENCES "egresos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "liquidaciones_items" ADD CONSTRAINT "liquidaciones_items_liquidacion_id_fkey" FOREIGN KEY ("liquidacion_id") REFERENCES "liquidaciones"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "liquidaciones_items" ADD CONSTRAINT "liquidaciones_items_personal_id_fkey" FOREIGN KEY ("personal_id") REFERENCES "personal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Escritos a mano: Prisma no declara índices parciales.
CREATE UNIQUE INDEX "personal_cuil_unico" ON "personal" ("cuil") WHERE ("eliminado_en" IS NULL AND "cuil" IS NOT NULL);
CREATE UNIQUE INDEX "liquidaciones_periodo_tipo_unico" ON "liquidaciones" ("periodo", "tipo") WHERE ("eliminado_en" IS NULL);
