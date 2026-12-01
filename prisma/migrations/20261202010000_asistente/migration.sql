-- A2: el asistente dentro del sistema. Conversaciones por persona, propuestas pendientes de
-- confirmar y archivos adjuntos al chat. Tablas nuevas, sin datos que migrar.

-- CreateTable
CREATE TABLE "asistente_mensajes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "conversacion_id" UUID NOT NULL,
    "rol" TEXT NOT NULL,
    "contenido" JSONB NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "asistente_mensajes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "asistente_mensajes_rol_valido" CHECK ("rol" IN ('persona', 'asistente', 'herramienta'))
);

-- CreateTable
CREATE TABLE "asistente_propuestas" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "conversacion_id" UUID NOT NULL,
    "accion" TEXT NOT NULL,
    "argumentos" JSONB NOT NULL,
    "ficha" JSONB NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'pendiente',
    "vence_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "resuelta_en" TIMESTAMPTZ(3),
    "resultado" TEXT,

    CONSTRAINT "asistente_propuestas_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "asistente_propuestas_estado_valido" CHECK ("estado" IN ('pendiente', 'confirmada', 'cancelada', 'vencida', 'fallida'))
);

-- CreateTable
CREATE TABLE "asistente_adjuntos" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "archivo" BYTEA NOT NULL,
    "imagenes" JSONB NOT NULL,
    "texto_qr" TEXT,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "asistente_adjuntos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "asistente_mensajes_usuario_id_conversacion_id_creado_en_idx" ON "asistente_mensajes"("usuario_id", "conversacion_id", "creado_en");

-- CreateIndex
CREATE INDEX "asistente_mensajes_creado_en_idx" ON "asistente_mensajes"("creado_en");

-- CreateIndex
CREATE INDEX "asistente_propuestas_usuario_id_estado_idx" ON "asistente_propuestas"("usuario_id", "estado");

-- CreateIndex
CREATE INDEX "asistente_adjuntos_usuario_id_creado_en_idx" ON "asistente_adjuntos"("usuario_id", "creado_en");

-- AddForeignKey
ALTER TABLE "asistente_mensajes" ADD CONSTRAINT "asistente_mensajes_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asistente_propuestas" ADD CONSTRAINT "asistente_propuestas_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asistente_adjuntos" ADD CONSTRAINT "asistente_adjuntos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
