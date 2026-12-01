-- Reportar un problema (R16): problemas, sugerencias y dudas de quien usa el sistema. Tabla nueva, sin datos que migrar.

-- CreateTable
CREATE TABLE "reportes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tipo" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "urgencia" TEXT,
    "ruta" TEXT NOT NULL,
    "titulo_pantalla" TEXT NOT NULL,
    "contexto" JSONB NOT NULL,
    "captura_id" UUID,
    "estado" TEXT NOT NULL DEFAULT 'nuevo',
    "respuesta" TEXT,
    "estado_en" TIMESTAMPTZ(3) NOT NULL,
    "usuario_id" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_por" JSONB NOT NULL,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
    "actualizado_por" JSONB NOT NULL,
    "eliminado_en" TIMESTAMPTZ(3),
    "eliminado_por" JSONB,

    CONSTRAINT "reportes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "reportes_tipo_valido" CHECK ("tipo" IN ('problema', 'sugerencia', 'duda')),
    CONSTRAINT "reportes_urgencia_valida" CHECK ("urgencia" IS NULL OR ("tipo" = 'problema' AND "urgencia" IN ('frena', 'molesta'))),
    CONSTRAINT "reportes_estado_valido" CHECK ("estado" IN ('nuevo', 'visto', 'en_curso', 'resuelto', 'descartado')),
    CONSTRAINT "reportes_texto_no_vacio" CHECK (length(btrim("texto")) > 0)
);

-- CreateIndex
CREATE INDEX "reportes_estado_estado_en_idx" ON "reportes"("estado", "estado_en");

-- CreateIndex
CREATE INDEX "reportes_usuario_id_creado_en_idx" ON "reportes"("usuario_id", "creado_en");

-- AddForeignKey
ALTER TABLE "reportes" ADD CONSTRAINT "reportes_captura_id_fkey" FOREIGN KEY ("captura_id") REFERENCES "documentos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reportes" ADD CONSTRAINT "reportes_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
