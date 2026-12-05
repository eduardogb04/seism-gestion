-- Reversión de 20261205230000_mcp_llamadas_tipo: se pierde el tipo de cada llamada.
ALTER TABLE "mcp_llamadas" DROP COLUMN "tipo";
