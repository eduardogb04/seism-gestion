-- Altas de B4a. Las cuentas existentes arrancan con saldo desconocido.
BEGIN;

ALTER TABLE "cuentas"
    ADD COLUMN "saldo_inicial_centavos" BIGINT,
    ADD COLUMN "saldo_inicial_fecha" DATE,
    ADD COLUMN "mapeo_extracto" JSONB,
    ADD CONSTRAINT "cuentas_saldo_inicial_completo"
        CHECK (num_nonnulls("saldo_inicial_centavos", "saldo_inicial_fecha") IN (0, 2));

CREATE TABLE "movimientos_cuenta" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "clase" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "cuenta_salida_id" UUID,
    "salida_centavos" BIGINT,
    "salida_moneda" TEXT,
    "fecha_salida" DATE,
    "cuenta_entrada_id" UUID,
    "entrada_centavos" BIGINT,
    "entrada_moneda" TEXT,
    "fecha_entrada" DATE,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_por" JSONB NOT NULL,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
    "actualizado_por" JSONB NOT NULL,
    "eliminado_en" TIMESTAMPTZ(3),
    "eliminado_por" JSONB,
    CONSTRAINT "movimientos_cuenta_puntas_completas" CHECK (
      num_nonnulls("cuenta_salida_id", "salida_centavos", "salida_moneda", "fecha_salida") IN (0, 4)
      AND num_nonnulls("cuenta_entrada_id", "entrada_centavos", "entrada_moneda", "fecha_entrada") IN (0, 4)
      AND ("salida_centavos" IS NULL OR "salida_centavos" > 0)
      AND ("entrada_centavos" IS NULL OR "entrada_centavos" > 0)
    ),
    CONSTRAINT "movimientos_cuenta_clase_puntas" CHECK (
      ("clase" = 'transferencia' AND "cuenta_salida_id" IS NOT NULL AND "cuenta_entrada_id" IS NOT NULL AND "cuenta_salida_id" <> "cuenta_entrada_id"
        AND ("entrada_moneda" <> "salida_moneda" OR "entrada_centavos" = "salida_centavos"))
      OR ("clase" IN ('aporte_socio', 'interes') AND "cuenta_entrada_id" IS NOT NULL AND "cuenta_salida_id" IS NULL)
      OR ("clase" = 'retiro_socio' AND "cuenta_salida_id" IS NOT NULL AND "cuenta_entrada_id" IS NULL)
      OR ("clase" = 'ajuste' AND num_nonnulls("cuenta_salida_id", "cuenta_entrada_id") = 1 AND length(btrim("motivo")) > 0)
    ),
    CONSTRAINT "movimientos_cuenta_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "extracto_lotes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "cuenta_id" UUID NOT NULL,
    "completo" BOOLEAN NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_por" JSONB NOT NULL,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
    "actualizado_por" JSONB NOT NULL,
    CONSTRAINT "extracto_lotes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "extracto_lineas" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "lote_id" UUID NOT NULL,
    "cuenta_id" UUID NOT NULL,
    "fila" INTEGER NOT NULL,
    "fecha" DATE NOT NULL,
    "descripcion" TEXT NOT NULL,
    "importe_centavos" BIGINT NOT NULL,
    "moneda" TEXT NOT NULL,
    "saldo_centavos" BIGINT,
    "referencia" TEXT,
    "huella" TEXT NOT NULL,
    "estado" TEXT NOT NULL,
    "motivo" TEXT,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_por" JSONB NOT NULL,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
    "actualizado_por" JSONB NOT NULL,
    "eliminado_en" TIMESTAMPTZ(3),
    "eliminado_por" JSONB,
    CONSTRAINT "extracto_lineas_estado_valido" CHECK ("estado" IN ('pendiente', 'posible_repetida', 'ignorada')),
    CONSTRAINT "extracto_lineas_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "conciliaciones" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "cuenta_id" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_por" JSONB NOT NULL,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
    "actualizado_por" JSONB NOT NULL,
    "eliminado_en" TIMESTAMPTZ(3),
    "eliminado_por" JSONB,
    CONSTRAINT "conciliaciones_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "conciliaciones_vinculos" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "conciliacion_id" UUID NOT NULL,
    "linea_id" UUID,
    "registro" TEXT,
    CONSTRAINT "conciliaciones_vinculos_origen" CHECK (num_nonnulls("linea_id", "registro") = 1),
    CONSTRAINT "conciliaciones_vinculos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "movimientos_cuenta_cuenta_salida_id_fecha_salida_idx" ON "movimientos_cuenta"("cuenta_salida_id", "fecha_salida");
CREATE INDEX "movimientos_cuenta_cuenta_entrada_id_fecha_entrada_idx" ON "movimientos_cuenta"("cuenta_entrada_id", "fecha_entrada");
CREATE INDEX "extracto_lotes_cuenta_id_creado_en_idx" ON "extracto_lotes"("cuenta_id", "creado_en");
CREATE INDEX "extracto_lineas_cuenta_id_fecha_idx" ON "extracto_lineas"("cuenta_id", "fecha");
CREATE UNIQUE INDEX "extracto_lineas_lote_id_fila_key" ON "extracto_lineas"("lote_id", "fila");
CREATE INDEX "conciliaciones_cuenta_id_eliminado_en_idx" ON "conciliaciones"("cuenta_id", "eliminado_en");
CREATE UNIQUE INDEX "conciliaciones_vinculos_conciliacion_id_linea_id_key" ON "conciliaciones_vinculos"("conciliacion_id", "linea_id");
CREATE UNIQUE INDEX "conciliaciones_vinculos_conciliacion_id_registro_key" ON "conciliaciones_vinculos"("conciliacion_id", "registro");
CREATE INDEX "conciliaciones_vinculos_linea_id_idx" ON "conciliaciones_vinculos"("linea_id");
CREATE INDEX "conciliaciones_vinculos_registro_idx" ON "conciliaciones_vinculos"("registro");
ALTER TABLE "movimientos_cuenta" ADD CONSTRAINT "movimientos_cuenta_cuenta_salida_id_fkey" FOREIGN KEY ("cuenta_salida_id") REFERENCES "cuentas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "movimientos_cuenta" ADD CONSTRAINT "movimientos_cuenta_cuenta_entrada_id_fkey" FOREIGN KEY ("cuenta_entrada_id") REFERENCES "cuentas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "extracto_lotes" ADD CONSTRAINT "extracto_lotes_cuenta_id_fkey" FOREIGN KEY ("cuenta_id") REFERENCES "cuentas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "extracto_lineas" ADD CONSTRAINT "extracto_lineas_cuenta_id_fkey" FOREIGN KEY ("cuenta_id") REFERENCES "cuentas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "extracto_lineas" ADD CONSTRAINT "extracto_lineas_lote_id_fkey" FOREIGN KEY ("lote_id") REFERENCES "extracto_lotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "conciliaciones" ADD CONSTRAINT "conciliaciones_cuenta_id_fkey" FOREIGN KEY ("cuenta_id") REFERENCES "cuentas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "conciliaciones_vinculos" ADD CONSTRAINT "conciliaciones_vinculos_conciliacion_id_fkey" FOREIGN KEY ("conciliacion_id") REFERENCES "conciliaciones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "conciliaciones_vinculos" ADD CONSTRAINT "conciliaciones_vinculos_linea_id_fkey" FOREIGN KEY ("linea_id") REFERENCES "extracto_lineas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Cubre todas las vías de anulación, en la misma transacción que el registro de plata.
CREATE FUNCTION "desconciliar_registro_anulado"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    WITH afectadas AS (
        SELECT c."id"
        FROM "conciliaciones" AS c
        WHERE c."eliminado_en" IS NULL AND EXISTS (
            SELECT 1 FROM "conciliaciones_vinculos" v
            WHERE v."conciliacion_id" = c."id" AND v."registro" = TG_ARGV[0] || ':' || NEW."id"::text
        )
        ORDER BY c."id"
        FOR UPDATE OF c
    ),
    deshechas AS (
        UPDATE "conciliaciones" AS c
        SET "eliminado_en" = NEW."eliminado_en", "eliminado_por" = NEW."eliminado_por",
            "actualizado_en" = NEW."eliminado_en", "actualizado_por" = NEW."eliminado_por"
        FROM afectadas
        WHERE c."id" = afectadas."id"
        RETURNING c."id"
    )
    INSERT INTO "auditoria" ("entidad", "entidad_id", "accion", "antes", "despues", "actor", "en")
    SELECT 'Conciliacion', "id"::text, 'eliminar',
           jsonb_build_object('registro', TG_ARGV[0] || ':' || NEW."id"::text, 'motivo', 'registro anulado'),
           NULL, NEW."eliminado_por", NEW."eliminado_en"
    FROM deshechas;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "pagos_desconciliar_anulacion"
AFTER UPDATE OF "eliminado_en" ON "pagos" FOR EACH ROW
WHEN (OLD."eliminado_en" IS NULL AND NEW."eliminado_en" IS NOT NULL)
EXECUTE FUNCTION "desconciliar_registro_anulado"('pago');

CREATE TRIGGER "cobros_desconciliar_anulacion"
AFTER UPDATE OF "eliminado_en" ON "cobros" FOR EACH ROW
WHEN (OLD."eliminado_en" IS NULL AND NEW."eliminado_en" IS NOT NULL)
EXECUTE FUNCTION "desconciliar_registro_anulado"('cobro');

CREATE TRIGGER "movimientos_cuenta_desconciliar_anulacion"
AFTER UPDATE OF "eliminado_en" ON "movimientos_cuenta" FOR EACH ROW
WHEN (OLD."eliminado_en" IS NULL AND NEW."eliminado_en" IS NOT NULL)
EXECUTE FUNCTION "desconciliar_registro_anulado"('movimiento');

COMMIT;
