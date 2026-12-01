-- A1: quién pidió cada lectura de IA (límite por persona y panel de Configuración → IA).
ALTER TABLE "uso_ia" ADD COLUMN "pedido_por" UUID;
CREATE INDEX "uso_ia_pedido_por_en_idx" ON "uso_ia"("pedido_por", "en");
