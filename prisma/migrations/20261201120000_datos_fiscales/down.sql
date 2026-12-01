-- Reversión de 20261201120000_datos_fiscales (P1, docs/convenciones-base.md).
-- Se pierden las retenciones por tipo, los desgloses fiscales y todos los datos fiscales cargados;
-- `cobros.retencion_centavos` queda como estaba (la suma de las retenciones).
DROP TABLE "egresos_importes";
DROP TABLE "cobros_retenciones";
ALTER TABLE "proveedores" DROP COLUMN "condicion_iva";
ALTER TABLE "egresos" DROP COLUMN "tipo_comprobante",
DROP COLUMN "punto_venta",
DROP COLUMN "numero_comprobante_fiscal",
DROP COLUMN "periodo_fiscal";
DROP INDEX "facturas_comprobante_unico";
ALTER TABLE "facturas" DROP COLUMN "letra",
DROP COLUMN "punto_venta",
DROP COLUMN "numero_comprobante",
DROP COLUMN "cae",
DROP COLUMN "cae_vencimiento",
DROP COLUMN "condicion_iva_cliente";
