UPDATE "configuracion"
SET "valor" = 'google/gemini-2.5-flash-lite'
WHERE "clave" = 'ia.modelo.lectura' AND "valor" = 'openai/gpt-6-luna';
