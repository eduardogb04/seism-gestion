-- Los camiones son del cliente (R11). Corre sobre datos reales: cada recurso de tipo camión de un
-- servicio pasa a `servicios_camiones` (con las cuatro inspecciones) y el recurso se da de baja.
-- Todo en una transacción: si la cuenta no cierra, aborta y no queda nada.

-- CreateTable
CREATE TABLE "servicios_camiones" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "servicio_id" UUID NOT NULL,
    "camion_id" UUID NOT NULL,
    "inspecciones" TEXT[],
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_por" JSONB NOT NULL,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
    "actualizado_por" JSONB NOT NULL,
    "eliminado_en" TIMESTAMPTZ(3),
    "eliminado_por" JSONB,

    CONSTRAINT "servicios_camiones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "camiones_inspecciones" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "camion_id" UUID NOT NULL,
    "tipo" TEXT NOT NULL,
    "fecha" DATE NOT NULL,
    "servicio_id" UUID,
    "resultado" TEXT NOT NULL DEFAULT 'aprobado',
    "observaciones" TEXT,
    "creado_en" TIMESTAMPTZ(3) NOT NULL,
    "creado_por" JSONB NOT NULL,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,
    "actualizado_por" JSONB NOT NULL,
    "eliminado_en" TIMESTAMPTZ(3),
    "eliminado_por" JSONB,

    CONSTRAINT "camiones_inspecciones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "servicios_camiones_servicio_id_idx" ON "servicios_camiones"("servicio_id");
CREATE INDEX "servicios_camiones_camion_id_idx" ON "servicios_camiones"("camion_id");
CREATE INDEX "camiones_inspecciones_camion_id_idx" ON "camiones_inspecciones"("camion_id");
CREATE INDEX "camiones_inspecciones_servicio_id_idx" ON "camiones_inspecciones"("servicio_id");

-- AddForeignKey
ALTER TABLE "servicios_camiones" ADD CONSTRAINT "servicios_camiones_servicio_id_fkey" FOREIGN KEY ("servicio_id") REFERENCES "servicios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "servicios_camiones" ADD CONSTRAINT "servicios_camiones_camion_id_fkey" FOREIGN KEY ("camion_id") REFERENCES "camiones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "camiones_inspecciones" ADD CONSTRAINT "camiones_inspecciones_camion_id_fkey" FOREIGN KEY ("camion_id") REFERENCES "camiones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "camiones_inspecciones" ADD CONSTRAINT "camiones_inspecciones_servicio_id_fkey" FOREIGN KEY ("servicio_id") REFERENCES "servicios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Escrito a mano: Prisma no declara índices parciales ni CHECK.
CREATE UNIQUE INDEX "servicios_camiones_unico" ON "servicios_camiones" ("servicio_id", "camion_id") WHERE ("eliminado_en" IS NULL);
ALTER TABLE "servicios_camiones" ADD CONSTRAINT "servicios_camiones_inspecciones_check"
  CHECK ("inspecciones" <@ ARRAY['visual_externa', 'visual_interna', 'estanqueidad', 'espesores']::TEXT[]);
ALTER TABLE "camiones_inspecciones" ADD CONSTRAINT "camiones_inspecciones_tipo_check"
  CHECK ("tipo" IN ('visual_externa', 'visual_interna', 'estanqueidad', 'espesores'));
ALTER TABLE "camiones_inspecciones" ADD CONSTRAINT "camiones_inspecciones_resultado_check"
  CHECK ("resultado" IN ('aprobado', 'observado'));

-- Datos: cada recurso camión vigente pasa a `servicios_camiones` y el recurso se da de baja.
DO $$
DECLARE
  antes BIGINT;
  pasados BIGINT;
  sin_baja BIGINT;
BEGIN
  SELECT count(*) INTO antes FROM "servicios_recursos"
    WHERE "tipo" = 'camion' AND "camion_id" IS NOT NULL AND "eliminado_en" IS NULL;

  INSERT INTO "servicios_camiones" ("id", "servicio_id", "camion_id", "inspecciones",
    "creado_en", "creado_por", "actualizado_en", "actualizado_por")
  SELECT gen_random_uuid(), r."servicio_id", r."camion_id",
    ARRAY['visual_externa', 'visual_interna', 'estanqueidad', 'espesores']::TEXT[],
    now(), '{"tipo": "sistema", "proceso": "migracion-camiones-del-cliente"}'::jsonb,
    now(), '{"tipo": "sistema", "proceso": "migracion-camiones-del-cliente"}'::jsonb
  FROM (
    SELECT DISTINCT "servicio_id", "camion_id" FROM "servicios_recursos"
    WHERE "tipo" = 'camion' AND "camion_id" IS NOT NULL AND "eliminado_en" IS NULL
  ) r;

  UPDATE "servicios_recursos"
  SET "eliminado_en" = now(),
      "eliminado_por" = '{"tipo": "sistema", "proceso": "migracion-camiones-del-cliente"}'::jsonb
  WHERE "tipo" = 'camion' AND "camion_id" IS NOT NULL AND "eliminado_en" IS NULL;

  -- Cada recurso dado de baja tiene su par servicio-camión vigente (los repetidos cuentan una vez cada uno).
  SELECT count(*) INTO pasados FROM "servicios_recursos" r
    WHERE r."eliminado_por" ->> 'proceso' = 'migracion-camiones-del-cliente'
      AND EXISTS (SELECT 1 FROM "servicios_camiones" c
        WHERE c."servicio_id" = r."servicio_id" AND c."camion_id" = r."camion_id" AND c."eliminado_en" IS NULL);
  SELECT count(*) INTO sin_baja FROM "servicios_recursos"
    WHERE "tipo" = 'camion' AND "camion_id" IS NOT NULL AND "eliminado_en" IS NULL;
  IF antes <> pasados OR sin_baja <> 0 THEN
    RAISE EXCEPTION 'R11: recursos camión antes=%, pasados=%, sin dar de baja=%', antes, pasados, sin_baja;
  END IF;
END $$;
