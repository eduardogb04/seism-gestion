-- Exportaciones de datos para las IAs (O7): enlace de descarga de un solo uso, 15 minutos.
CREATE TYPE "estado_exportacion" AS ENUM ('lista', 'descargada', 'vencida');

CREATE TABLE "exportaciones" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "referencia" TEXT,
    "formato" TEXT NOT NULL,
    "filas" INTEGER NOT NULL,
    "estado" "estado_exportacion" NOT NULL DEFAULT 'lista',
    "expira_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "descargada_en" TIMESTAMPTZ(3),

    CONSTRAINT "exportaciones_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "exportaciones_usuario_id_idx" ON "exportaciones"("usuario_id");
CREATE INDEX "exportaciones_estado_expira_en_idx" ON "exportaciones"("estado", "expira_en");

ALTER TABLE "exportaciones" ADD CONSTRAINT "exportaciones_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
