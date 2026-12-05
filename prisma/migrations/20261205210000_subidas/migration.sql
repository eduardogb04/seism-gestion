-- Subidas en dos pasos para las IAs (O4): enlace de un solo uso, archivo de hasta 100 MB.
CREATE TYPE "estado_subida" AS ENUM ('pendiente', 'recibida', 'usada', 'vencida');

CREATE TABLE "subidas" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "tamano_declarado" INTEGER NOT NULL,
    "estado" "estado_subida" NOT NULL DEFAULT 'pendiente',
    "referencia" TEXT,
    "tamano" INTEGER,
    "expira_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "recibida_en" TIMESTAMPTZ(3),
    "usada_en" TIMESTAMPTZ(3),

    CONSTRAINT "subidas_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "subidas_usuario_id_idx" ON "subidas"("usuario_id");
CREATE INDEX "subidas_estado_expira_en_idx" ON "subidas"("estado", "expira_en");

ALTER TABLE "subidas" ADD CONSTRAINT "subidas_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
