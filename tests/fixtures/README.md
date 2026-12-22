# tests/fixtures

Archivos que levantan algunos tests. Quedan fuera del typecheck, del lint y de los límites.

- `comprobantes/`: comprobantes inventados, para probar la lectura con IA (ver `LEEME.txt`).
- `proceso/muere.ts`: un proceso que tiene que morir (F0-24); lo levanta `tests/casos-uso/log.test.ts`.
- `puertos-con-borrado/`: un puerto con borrado, para ver que `tests/dominio/puertos-sin-borrado.test.ts` lo detecta.
