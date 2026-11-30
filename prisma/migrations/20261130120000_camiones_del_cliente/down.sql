-- Reversión de 20261130120000_camiones_del_cliente (P1, docs/convenciones-base.md).
-- Los camiones de cada servicio vuelven a ser recursos de tipo camión (los que la migración dio de
-- baja, reactivados; los cargados después, nuevos). Se pierden las inspecciones registradas.
DO $$
BEGIN
  UPDATE "servicios_recursos" r
  SET "eliminado_en" = NULL, "eliminado_por" = NULL
  WHERE r."eliminado_por" ->> 'proceso' = 'migracion-camiones-del-cliente'
    AND EXISTS (SELECT 1 FROM "servicios_camiones" c
      WHERE c."servicio_id" = r."servicio_id" AND c."camion_id" = r."camion_id" AND c."eliminado_en" IS NULL);

  INSERT INTO "servicios_recursos" ("id", "servicio_id", "tipo", "camion_id",
    "creado_en", "creado_por", "actualizado_en", "actualizado_por")
  SELECT gen_random_uuid(), c."servicio_id", 'camion', c."camion_id",
    now(), '{"tipo": "sistema", "proceso": "reversion-camiones-del-cliente"}'::jsonb,
    now(), '{"tipo": "sistema", "proceso": "reversion-camiones-del-cliente"}'::jsonb
  FROM "servicios_camiones" c
  WHERE c."eliminado_en" IS NULL
    AND NOT EXISTS (SELECT 1 FROM "servicios_recursos" r
      WHERE r."servicio_id" = c."servicio_id" AND r."camion_id" = c."camion_id"
        AND r."tipo" = 'camion' AND r."eliminado_en" IS NULL);
END $$;

-- DropTable (con sus claves y los índices y restricciones escritos a mano)
DROP TABLE "camiones_inspecciones";
DROP TABLE "servicios_camiones";
