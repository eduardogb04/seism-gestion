-- Recordatorios y reuniones propios del calendario (R15). Tabla nueva, sin datos que migrar.

-- CreateTable
CREATE TABLE "recordatorios" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "titulo" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "fecha" DATE NOT NULL,
    "hora" TEXT,
    "duracion_minutos" INTEGER,
    "lugar" TEXT,
    "descripcion" TEXT,
    "servicio_id" UUID,
    "cliente_id" UUID,
    "responsable_id" UUID NOT NULL,
    "compartido" BOOLEAN NOT NULL,
    "aviso_dias" INTEGER NOT NULL,
    "repeticion" TEXT NOT NULL,
    "repetir_hasta" DATE,
    "hecho_en" TIMESTAMPTZ(3),
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_por" JSONB NOT NULL,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
    "actualizado_por" JSONB NOT NULL,
    "eliminado_en" TIMESTAMPTZ(3),
    "eliminado_por" JSONB,

    CONSTRAINT "recordatorios_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "recordatorios_tipo_valido" CHECK ("tipo" IN ('reunion', 'recordatorio', 'llamada', 'otro')),
    CONSTRAINT "recordatorios_repeticion_valida" CHECK ("repeticion" IN ('no', 'semanal', 'mensual')),
    CONSTRAINT "recordatorios_aviso_valido" CHECK ("aviso_dias" BETWEEN 0 AND 30),
    CONSTRAINT "recordatorios_hora_valida" CHECK ("hora" IS NULL OR "hora" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
    CONSTRAINT "recordatorios_duracion_valida" CHECK ("duracion_minutos" IS NULL OR ("hora" IS NOT NULL AND "duracion_minutos" BETWEEN 1 AND 1440)),
    CONSTRAINT "recordatorios_repetir_hasta_valido" CHECK ("repetir_hasta" IS NULL OR "repeticion" <> 'no')
);

-- CreateIndex
CREATE INDEX "recordatorios_fecha_idx" ON "recordatorios"("fecha");

-- CreateIndex
CREATE INDEX "recordatorios_responsable_id_idx" ON "recordatorios"("responsable_id");

-- AddForeignKey
ALTER TABLE "recordatorios" ADD CONSTRAINT "recordatorios_servicio_id_fkey" FOREIGN KEY ("servicio_id") REFERENCES "servicios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recordatorios" ADD CONSTRAINT "recordatorios_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recordatorios" ADD CONSTRAINT "recordatorios_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
