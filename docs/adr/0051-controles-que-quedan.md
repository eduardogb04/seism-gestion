# ADR 0051 — Los controles que quedan

**Fecha:** 2026-12-22
**Estado:** Vigente
**Decide:** Eduardo pidió eliminar los que sobran y arreglar los indispensables; cuáles, criterio técnico.

## Contexto

El check `ci` llevaba semanas en rojo en `rediseno-prueba`. Con el rojo permanente nadie lo miraba, y
tapó tres fallas reales (cargar una cotización sin hitos de la IA, pagar en dólares desde una cuenta en
pesos y una fuente de tipo de cambio de más de 20 letras). En todas el dato se rechazaba y el
formulario no decía por qué. Los e2e las marcaban.

## Decisión

**Se sacan**, porque no protegen al sistema o repiten a otro:

- Mutation testing (ADR 0017): informaba y nadie actuaba sobre el puntaje; además frenaba `vitest` 4.x.
- Los `*:fixtures` de tipos, lint y límites: controles que probaban a otros controles.
- `sin-any.ts` (ADR 0002): lo hace `noExplicitAny` de Biome.
- El nivel `extraccion` y sus golden files. Queda lo que importaba: `tests/dominio/catalogo-errores.test.ts`
  cuida que un código de error no se borre ni cambie de tipo; los textos se cambian libremente.
- El tope de 15 s de `test:dominio`: dependía de la máquina.
- Dos tests que leían `ci.yml`, `docker-compose.yml` y los scripts como texto (la imagen de Postgres
  repetida y las variables de entorno de cada arranque): lo prueban `imagen:prueba` y el e2e, que
  levantan los procesos de verdad.
- En CI, los pasos repetidos: `test:dominio` y `test:operaciones` (ya corren en `test`), `drift` (ADR 0011;
  lo hace `migraciones.test.ts`) y `build` (lo hace `imagen`). Un push a una rama de tarea ya no corre
  CI: corre su PR.
- La regla `app-worker-dominio-solo-tipos` (ADR 0004): las funciones del dominio son puras y obligaba a
  reexportarlas. Escribir sigue pasando por una operación, con permiso y auditoría.

**Quedan:** tipos, lint, límites entre capas, tests de dominio, operaciones y casos de uso, imagen, e2e y
gitleaks (el repo es público).

`no-circular` no cuenta un ciclo cortado con `import()`: se resuelve al correr, no al cargar.

## Consecuencias

Un rojo en `ci` vuelve a querer decir que algo está roto: se arregla antes de integrar.
