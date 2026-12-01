-- Reversión de 20261202010000_asistente: se pierden las conversaciones, las propuestas y los adjuntos del asistente.
DROP TABLE "asistente_adjuntos";
DROP TABLE "asistente_propuestas";
DROP TABLE "asistente_mensajes";
