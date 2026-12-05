-- Conector MCP (O5, 05/12): clientes de IA registrados, códigos y tokens de OAuth (solo hashes) y el log de llamadas.
CREATE TABLE "mcp_clientes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "nombre" TEXT NOT NULL,
    "redirect_uris" JSONB NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "mcp_clientes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mcp_codigos" (
    "hash" TEXT NOT NULL,
    "cliente_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "redirect_uri" TEXT NOT NULL,
    "code_challenge" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "expira_en" TIMESTAMPTZ(3) NOT NULL,
    "usado_en" TIMESTAMPTZ(3),
    CONSTRAINT "mcp_codigos_pkey" PRIMARY KEY ("hash"),
    CONSTRAINT "mcp_codigos_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "mcp_clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "mcp_codigos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "mcp_tokens" (
    "hash" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "cliente_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "resource" TEXT NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "expira_en" TIMESTAMPTZ(3) NOT NULL,
    "revocado_en" TIMESTAMPTZ(3),
    "ultimo_uso" TIMESTAMPTZ(3),
    CONSTRAINT "mcp_tokens_pkey" PRIMARY KEY ("hash"),
    CONSTRAINT "mcp_tokens_tipo_check" CHECK ("tipo" IN ('acceso', 'renovacion')),
    CONSTRAINT "mcp_tokens_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "mcp_clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "mcp_tokens_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "mcp_tokens_usuario_id_cliente_id_idx" ON "mcp_tokens"("usuario_id", "cliente_id");

-- Sin el contenido de la entrada ni de la salida; sin claves foráneas para que el log sobreviva a todo.
CREATE TABLE "mcp_llamadas" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "cliente_id" UUID,
    "operacion" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "codigo" TEXT,
    "duracion_ms" INTEGER NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "mcp_llamadas_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "mcp_llamadas_creado_en_idx" ON "mcp_llamadas"("creado_en");
