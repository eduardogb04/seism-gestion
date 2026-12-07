-- Reversión de 20261207130045_hitos_cobrables: se pierde lo que se cobra de cada hito.
ALTER TABLE "plantillas_hitos_items" DROP CONSTRAINT "plantillas_hitos_items_porcentaje";
ALTER TABLE "plantillas_hitos_items" DROP COLUMN "porcentaje";
ALTER TABLE "servicios_hitos" DROP CONSTRAINT "servicios_hitos_cobro_coherente";
ALTER TABLE "servicios_hitos"
  DROP COLUMN "porcentaje",
  DROP COLUMN "importe_moneda",
  DROP COLUMN "importe_centavos",
  DROP COLUMN "cobrable";
