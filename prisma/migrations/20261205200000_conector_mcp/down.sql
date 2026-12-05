-- Reversión de 20261205200000_conector_mcp: se pierden los clientes, los tokens y el log de llamadas del conector.
DROP TABLE "mcp_llamadas";
DROP TABLE "mcp_tokens";
DROP TABLE "mcp_codigos";
DROP TABLE "mcp_clientes";
