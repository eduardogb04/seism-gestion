-- Reversión de 20261201150000_uso_ia_pedido_por: se pierde quién pidió cada lectura.
DROP INDEX "uso_ia_pedido_por_en_idx";
ALTER TABLE "uso_ia" DROP COLUMN "pedido_por";
