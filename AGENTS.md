# AGENTS.md

Sistema de gestión de operaciones para una consultora chica de servicios a la minería: servicios,
vencimientos, documentos, ingresos, egresos e impuestos. Monolito en TypeScript: Next.js (App
Router), PostgreSQL, Prisma y un worker para tareas programadas. Lo construyen agentes; el dueño
define el negocio y prueba las pantallas.

Este archivo trae lo que no se ve leyendo el código. El cómo queda a tu criterio: explorá lo que
haga falta y elegí la mejor solución.

## Reglas fijas

1. **Nada real en el repo, que es público.** Ni datos de la empresa, clientes, personas, montos,
   documentos, secretos ni `.env`; tampoco en tests, ramas o mensajes de commit. Los datos de ejemplo
   son inventados. Si dudás, no entra.
2. **La plata no se edita:** se anula y se carga de nuevo. No hay borrado físico, salvo las sesiones.
3. **Toda escritura exige un actor con permiso y deja auditoría.** Solo un administrador cambia
   usuarios, y siempre queda al menos uno activo.
4. **La IA propone; una persona confirma.** Toda llamada a un modelo pasa por `src/puertos/ia.ts` o
   el conversador del asistente, que controlan el gasto y lo registran.
5. **Las reglas de negocio no se inventan.** Si falta una: la opción más segura, dicha en el PR.
6. **Ningún log lleva secretos ni datos personales.**

## Comandos

```bash
npm ci
npm run arrancar      # Postgres, migraciones, datos de ejemplo y la app en localhost:3000
npm run dev           # solo la app; necesita .env (copiar .env.example)
npm run verificar     # tipos, lint, límites, tests y fixtures (necesita Docker)
npm run test:dominio  # reglas puras: rápido, sin Docker
npm run test:e2e      # Playwright contra la imagen
npm run db:migrate    # aplica migraciones
npm run operaciones:docs   # regenera docs/operaciones.md
```

## Lo que conviene saber

- **Importes** en centavos (`bigint`) con su moneda (`src/dominio/compartido/importe.ts`). Saldos,
  IVA y totales se calculan, no se guardan. El estado de un servicio es su último evento.
- **Fechas:** las de negocio van sin hora; los instantes, en UTC; se muestran en hora de Argentina.
  El dominio recibe el reloj inyectado.
- **Errores** con código estable del catálogo (`src/dominio/compartido/errores/catalogo.ts`); un
  código no se reutiliza. A la persona se le habla en castellano, sin texto técnico.
- **Operaciones** (`src/server/operaciones/`): lo que hace una pantalla también lo ofrecen el
  conector MCP y el asistente. Una acción nueva se suma al registro.
- **Next.js 16** cambió mucho: la guía de la versión instalada está en `node_modules/next/dist/docs/`.
- **Colores** solo por nombre de rol (`bg-superficie`, `text-texto-suave`), definidos en
  `src/app/globals.css` para claro y oscuro.
- **Migraciones:** `migration.sql` y `down.sql`, aplicadas con `migrate deploy`. Si la base local
  tiene datos que importan, no uses `migrate dev` ni `migrate reset`: la borran.
- **Capas:** `dominio`, `casos-uso`, `puertos` y `adaptadores` tienen límites que controla
  `npm run limites`. Los módulos nuevos van en `src/server/<módulo>` con Prisma directo; un puerto,
  solo para algo externo de verdad (mail, IA, archivos).
- **Los controles automáticos** (tipos, lint, límites, tests) están al servicio del código. Si uno
  estorba una solución mejor, se cambia el control en el mismo PR y se explica por qué.

## Terminado

Funciona de punta a punta y lo probaste; si cambió una pantalla, en claro, oscuro y celular. Lo que
toca plata, permisos o estados tiene tests. `npm run verificar` pasa. `main` recibe cambios por PR
con el check `ci` en verde. Un paso manual que quede, va a `RUNBOOK.md`.

## Referencia

- `docs/referencia-tecnica.md`: el detalle por tema (CI, imagen, base, identidad, *Cómo se
  agrega...*). Es largo: buscá la sección que necesites. Describe también un método de trabajo que ya
  no se usa; si choca con este archivo, manda este.
- `docs/arquitectura.md`, `docs/convenciones-base.md`, `docs/operaciones.md`, `docs/adr/`, `RUNBOOK.md`.
