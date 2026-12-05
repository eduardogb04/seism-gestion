-- Enlace de suscripción iCal por usuario (O6): solo el hash del token; una activa por usuario.
CREATE TABLE "calendario_suscripciones" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "revocado_en" TIMESTAMPTZ(3),
    "ultimo_uso" TIMESTAMPTZ(3),

    CONSTRAINT "calendario_suscripciones_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "calendario_suscripciones_token_hash_key" ON "calendario_suscripciones"("token_hash");
CREATE INDEX "calendario_suscripciones_usuario_id_idx" ON "calendario_suscripciones"("usuario_id");

ALTER TABLE "calendario_suscripciones" ADD CONSTRAINT "calendario_suscripciones_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
