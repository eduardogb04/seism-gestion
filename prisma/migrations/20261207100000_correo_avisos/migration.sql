-- M1: avisos por mail. Preferencia por persona y registro de envíos (sin el cuerpo).
ALTER TABLE "usuarios" ADD COLUMN "resumen_por_mail" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "correos_enviados" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "en" TIMESTAMPTZ(3) NOT NULL,
    "usuario_id" UUID,
    "destinatario" TEXT NOT NULL,
    "asunto" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "estado" TEXT NOT NULL,
    "id_proveedor" TEXT,
    "error" TEXT,

    CONSTRAINT "correos_enviados_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "correos_enviados_en_idx" ON "correos_enviados"("en");

ALTER TABLE "correos_enviados" ADD CONSTRAINT "correos_enviados_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE RESTRICT;
