# Operaciones

Generado por `npm run operaciones:docs` desde `src/server/operaciones/`. No se edita a mano.

### usuarios.listar

Tipo: lectura. Usa la IA del sistema: no.

Lista todos los usuarios del sistema, también los revocados, con su rol y su último ingreso. Solo para administradores.

Sin campos de entrada.

### usuarios.dar_de_alta

Tipo: escritura. Usa la IA del sistema: no.

Da de alta un usuario con su email de Google, su nombre y su rol (administrador u operador). Solo para administradores; el email no puede estar repetido.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| nombre | string | sí | mín. largo 2, máx. largo 80 |
| email | string | sí | máx. largo 254 |
| rol | `administrador` \| `operador` | sí |  |

### usuarios.editar

Tipo: escritura. Usa la IA del sistema: no.

Cambia el nombre y el rol de un usuario (el email no se cambia). Solo para administradores; no se puede dejar el sistema sin administradores.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| usuarioId | string | sí | formato uuid |
| nombre | string | sí | mín. largo 2, máx. largo 80 |
| rol | `administrador` \| `operador` | sí |  |

### usuarios.revocar

Tipo: destructiva. Usa la IA del sistema: no.

Revoca a un usuario: deja de poder entrar y se le cierran las sesiones. Se puede deshacer con usuarios.reactivar. Pedir confirmación antes. Solo para administradores.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| usuarioId | string | sí | formato uuid |

### usuarios.reactivar

Tipo: escritura. Usa la IA del sistema: no.

Vuelve a habilitar a un usuario revocado para que pueda entrar. Solo para administradores.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| usuarioId | string | sí | formato uuid |

### usuarios.cerrar_sesiones

Tipo: escritura. Usa la IA del sistema: no.

Cierra todas las sesiones abiertas de un usuario sin revocarlo: tiene que volver a entrar. Solo para administradores.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| usuarioId | string | sí | formato uuid |

### calendario.mes

Tipo: lectura. Usa la IA del sistema: no.

Muestra lo que vence o empieza en un mes (vencimientos, facturas, egresos, cotizaciones, recordatorios...). Sin mes, el actual; sin tipos, todos.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| tipos | lista de string | no | máx. elementos 20 |

### calendario.ver_recordatorio

Tipo: lectura. Usa la IA del sistema: no.

Muestra un recordatorio o reunión del calendario por su id, si la persona puede verlo.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | formato uuid |

### calendario.crear_recordatorio

Tipo: escritura. Usa la IA del sistema: no.

Crea un recordatorio o reunión propio en el calendario: título, tipo, fecha, y opcionalmente hora, duración, lugar, repetición, aviso y vínculo a un cliente o servicio.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| titulo | string | sí | máx. largo 120 |
| tipo | `reunion` \| `recordatorio` \| `llamada` \| `otro` | sí |  |
| fecha | string | sí | máx. largo 10 |
| hora | string | no | máx. largo 5 |
| duracionMinutos | integer o string | no |  |
| lugar | string | no | máx. largo 200 |
| descripcion | string | no | máx. largo 2000 |
| repeticion | `no` \| `semanal` \| `mensual` | sí |  |
| repetirHasta | string | no | máx. largo 10 |
| avisoDias | integer o string | no |  |
| visibilidad | `todos` \| `yo` | no |  |
| clienteId | string | no | máx. largo 64 |
| servicioId | string | no | máx. largo 64 |

### calendario.editar_recordatorio

Tipo: escritura. Usa la IA del sistema: no.

Cambia un recordatorio o reunión del calendario. Se envían todos los campos, como al crearlo. Lo puede cambiar su responsable o un administrador.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | formato uuid |
| titulo | string | sí | máx. largo 120 |
| tipo | `reunion` \| `recordatorio` \| `llamada` \| `otro` | sí |  |
| fecha | string | sí | máx. largo 10 |
| hora | string | no | máx. largo 5 |
| duracionMinutos | integer o string | no |  |
| lugar | string | no | máx. largo 200 |
| descripcion | string | no | máx. largo 2000 |
| repeticion | `no` \| `semanal` \| `mensual` | sí |  |
| repetirHasta | string | no | máx. largo 10 |
| avisoDias | integer o string | no |  |
| visibilidad | `todos` \| `yo` | no |  |
| clienteId | string | no | máx. largo 64 |
| servicioId | string | no | máx. largo 64 |

### calendario.marcar_recordatorio_hecho

Tipo: escritura. Usa la IA del sistema: no.

Tilda o destilda como hecho un recordatorio que no se repite. En uno que se repite no hace nada: se termina con calendario.terminar_repeticion.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | formato uuid |
| hecho | boolean | sí |  |

### calendario.terminar_repeticion

Tipo: escritura. Usa la IA del sistema: no.

Termina la repetición de un recordatorio: deja de ocurrir después de hoy.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | formato uuid |

### calendario.borrar_recordatorio

Tipo: destructiva. Usa la IA del sistema: no.

Borra un recordatorio o reunión del calendario (baja lógica). Pedir confirmación antes. Lo puede borrar su responsable o un administrador.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | formato uuid |
