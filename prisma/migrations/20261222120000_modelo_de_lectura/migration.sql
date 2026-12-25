-- El modelo que lee comprobantes: el anterior copiaba mal números largos (CUIT, número de
-- comprobante) diciendo que estaba seguro. Medido con scripts/medir-lectura.mjs. Solo se cambia
-- si seguía el valor por defecto: el que eligió un administrador no se toca.
UPDATE "configuracion"
SET "valor" = 'openai/gpt-6-luna'
WHERE "clave" = 'ia.modelo.lectura' AND "valor" = 'google/gemini-2.5-flash-lite';
