-- H1: hitos que se cobran. Un hito puede llevar un importe fijo o un porcentaje (nunca los dos);
-- el de una plantilla lleva solo porcentaje.
ALTER TABLE "servicios_hitos"
  ADD COLUMN "cobrable" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "importe_centavos" BIGINT,
  ADD COLUMN "importe_moneda" TEXT,
  ADD COLUMN "porcentaje" DECIMAL(5,2);

ALTER TABLE "servicios_hitos"
  ADD CONSTRAINT "servicios_hitos_cobro_coherente" CHECK (
    ("cobrable" = false AND "importe_centavos" IS NULL AND "importe_moneda" IS NULL AND "porcentaje" IS NULL)
    OR ("cobrable" = true AND "porcentaje" IS NULL AND "importe_centavos" > 0 AND "importe_moneda" IN ('ARS', 'USD'))
    OR ("cobrable" = true AND "porcentaje" > 0 AND "porcentaje" <= 100 AND "importe_centavos" IS NULL AND "importe_moneda" IS NULL)
  );

ALTER TABLE "plantillas_hitos_items" ADD COLUMN "porcentaje" DECIMAL(5,2);
ALTER TABLE "plantillas_hitos_items"
  ADD CONSTRAINT "plantillas_hitos_items_porcentaje" CHECK ("porcentaje" IS NULL OR ("porcentaje" > 0 AND "porcentaje" <= 100));
