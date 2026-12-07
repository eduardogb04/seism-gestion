-- Reversión de 20261207100000_correo_avisos: se pierde el registro de envíos y la preferencia por persona.
DROP TABLE "correos_enviados";
ALTER TABLE "usuarios" DROP COLUMN "resumen_por_mail";
