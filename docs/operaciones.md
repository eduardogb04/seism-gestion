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

### calendario.generar_enlace_de_suscripcion

Tipo: escritura. Usa la IA del sistema: no.

Genera el enlace secreto (.ics) para suscribir el calendario propio en Google Calendar, Outlook o el celular: muestra lo mismo que /calendario, sin importes. Devuelve la url, que se muestra una sola vez. Si ya había uno, el anterior deja de andar.

Sin campos de entrada.

### calendario.cortar_enlace_de_suscripcion

Tipo: destructiva. Usa la IA del sistema: no.

Corta el enlace de suscripción del calendario propio: deja de andar ya, en todos los calendarios donde se haya pegado. Pedir confirmación antes.

Sin campos de entrada.

### calendario.estado_de_suscripcion

Tipo: lectura. Usa la IA del sistema: no.

Dice si la persona tiene un enlace de suscripción del calendario activo, desde cuándo y cuándo se leyó por última vez. No devuelve el enlace.

Sin campos de entrada.

### servicios.crear

Tipo: escritura. Usa la IA del sistema: no.

Da de alta un servicio de un cliente: tipo, título, contratación (puntual o recurrente), responsable, fecha de pedido y, si es recurrente, su vigencia. Pide antes el cliente y el tipo de servicio (servicios.crear_cliente, servicios.crear_tipo). Devuelve el id del servicio nuevo, que arranca en «Creado».

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| clienteId | string | no | máx. largo 64 |
| tipoServicioId | string | no | máx. largo 64 |
| titulo | string | no | máx. largo 5000 |
| modalidad | string | no | máx. largo 40 |
| responsableId | string | no | máx. largo 64 |
| fechaPedido | string | no | máx. largo 10 |
| llevaFactura | boolean o string | no |  |
| vigenciaDesde | string | no | máx. largo 10 |
| vigenciaHasta | string | no | máx. largo 10 |
| observaciones | string | no | máx. largo 5000 |

### servicios.crear_tipo

Tipo: escritura. Usa la IA del sistema: no.

Da de alta un tipo de servicio activo con su nombre y su modalidad de contratación. Se usa desde el alta de un servicio cuando falta el tipo. Devuelve su id y su nombre.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| nombre | string | sí | máx. largo 500 |
| modalidad | string | sí | máx. largo 40 |

### servicios.crear_cliente

Tipo: escritura. Usa la IA del sistema: no.

Da de alta un cliente desde el alta de un servicio, con los mismos campos y validaciones del catálogo de clientes. Devuelve su id y su nombre (razón social).

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| razonSocial | string | no | máx. largo 500 |
| cuit | string | no | máx. largo 500 |
| condicionIva | `responsable_inscripto` \| `monotributo` \| `exento` \| `consumidor_final` \| `no_alcanzado` | no |  |
| domicilio | string | no | máx. largo 500 |
| localidad | string | no | máx. largo 500 |
| provincia | `ciudad_autonoma_de_buenos_aires` \| `buenos_aires` \| `catamarca` \| `chaco` \| `chubut` \| `cordoba` \| `corrientes` \| `entre_rios` \| `formosa` \| `jujuy` \| `la_pampa` \| `la_rioja` \| `mendoza` \| `misiones` \| `neuquen` \| `rio_negro` \| `salta` \| `san_juan` \| `san_luis` \| `santa_cruz` \| `santa_fe` \| `santiago_del_estero` \| `tierra_del_fuego` \| `tucuman` | no |  |
| codigoPostal | string | no | máx. largo 500 |
| esCliente | boolean o `si` \| `on` \| `true` \| `false` \| `` | no |  |
| nombreCorto | string | no | máx. largo 500 |
| grupoId | string | no | máx. largo 64 |
| contactoNombre | string | no | máx. largo 500 |
| contactoTelefono | string | no | máx. largo 500 |
| contactoEmail | string | no | máx. largo 500 |
| emailFacturacion | string | no | máx. largo 500 |
| observaciones | string | no | máx. largo 5000 |

### servicios.editar

Tipo: escritura. Usa la IA del sistema: no.

Cambia los datos de un servicio (cliente, tipo, título, contratación, responsable, fechas, vigencia, observaciones) con las mismas reglas del alta. Pide el id del servicio.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| servicioId | string | sí | máx. largo 64 |
| clienteId | string | no | máx. largo 64 |
| tipoServicioId | string | no | máx. largo 64 |
| titulo | string | no | máx. largo 5000 |
| modalidad | string | no | máx. largo 40 |
| responsableId | string | no | máx. largo 64 |
| fechaPedido | string | no | máx. largo 10 |
| llevaFactura | boolean o string | no |  |
| vigenciaDesde | string | no | máx. largo 10 |
| vigenciaHasta | string | no | máx. largo 10 |
| observaciones | string | no | máx. largo 5000 |
| fechaInicioEstimada | string | no | máx. largo 10 |

### servicios.editar_planificacion

Tipo: escritura. Usa la IA del sistema: no.

Cambia solo el responsable y la fecha estimada de inicio de un servicio; el resto de sus datos queda como estaba. Se usa en la etapa «Adjudicado».

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| servicioId | string | sí | máx. largo 64 |
| responsableId | string | no | máx. largo 64 |
| fechaInicioEstimada | string | no | máx. largo 10 |

### servicios.dar_de_baja

Tipo: destructiva. Usa la IA del sistema: no.

Da de baja un servicio (baja lógica): solo si sigue en «Creado». Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| servicioId | string | sí | máx. largo 64 |

### servicios.cambiar_estado

Tipo: escritura. Usa la IA del sistema: no.

Pasa un servicio a otra etapa (a), con una nota opcional. Al pasar a «En ejecución» pide el inicio real (aaaa-mm-dd). Solo valen las transiciones que ofrece la etapa actual.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| servicioId | string | sí | máx. largo 64 |
| a | string | sí | máx. largo 40 |
| nota | string | no | máx. largo 5000 |
| inicioReal | string | no | máx. largo 10 |

### servicios.guardar_sitios

Tipo: escritura. Usa la IA del sistema: no.

Reemplaza los sitios que abarca un servicio. Todos tienen que ser sitios vigentes de su cliente.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| servicioId | string | sí | máx. largo 64 |
| sitioIds | lista de string | sí | máx. elementos 500 |

### servicios.cargar_cotizacion

Tipo: escritura. Usa la IA del sistema: no.

Carga una cotización de un servicio con su documento (obligatorio, va como archivo adjunto): fecha, importe con su moneda y vigencia en días. Desde la segunda versión pide el motivo de la revisión. Opcionalmente crea con ella los hitos del servicio (texto y, si se cobran, un importe con su moneda o un porcentaje, nunca los dos); los hitos que ya tiene no se tocan. Devuelve su id y su versión.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| servicioId | string | sí | máx. largo 64 |
| fecha | string | no | máx. largo 10 |
| importe | number o string | no |  |
| importeMoneda | string | no | máx. largo 10 |
| vigenciaDias | number o string | no |  |
| motivo | string | no | máx. largo 5000 |
| observaciones | string | no | máx. largo 5000 |
| hitos | lista de object | no | máx. elementos 30 |

### servicios.leer_cotizacion

Tipo: lectura. Usa la IA del sistema: sí.

Lee una cotización (páginas como imágenes) con la IA del sistema y propone la fecha, el importe, la vigencia y los hitos con lo que se cobra en cada uno. No guarda nada: la persona revisa y carga la cotización. Usa la IA del sistema: no se publica por MCP.

Sin campos de entrada.

### servicios.anular_cotizacion

Tipo: destructiva. Usa la IA del sistema: no.

Anula una cotización (baja lógica, con su documento); su versión no se reutiliza. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| cotizacionId | string | sí | máx. largo 64 |

### servicios.cargar_documento_de_alcance

Tipo: escritura. Usa la IA del sistema: no.

Carga un documento de alcance de un servicio (el archivo va como adjunto, es obligatorio).

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| servicioId | string | sí | máx. largo 64 |

### servicios.cargar_orden_de_compra

Tipo: escritura. Usa la IA del sistema: no.

Carga la orden de compra de un servicio: número, fecha, importe sin IVA con su moneda (y tipo de cambio si es en dólares). El documento es opcional y va como adjunto. Devuelve su id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| servicioId | string | sí | máx. largo 64 |
| numero | string | no | máx. largo 40 |
| fecha | string | no | máx. largo 10 |
| importe | number o string | no |  |
| importeMoneda | string | no | máx. largo 10 |
| cambio | number o string | no |  |
| cambioFuente | string | no | máx. largo 200 |
| observaciones | string | no | máx. largo 5000 |

### servicios.reemplazar_orden_de_compra

Tipo: escritura. Usa la IA del sistema: no.

Carga una orden de compra que reemplaza a la vigente: la anterior queda en la historia con sus facturas. Mismos datos que servicios.cargar_orden_de_compra; el documento es opcional.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| servicioId | string | sí | máx. largo 64 |
| numero | string | no | máx. largo 40 |
| fecha | string | no | máx. largo 10 |
| importe | number o string | no |  |
| importeMoneda | string | no | máx. largo 10 |
| cambio | number o string | no |  |
| cambioFuente | string | no | máx. largo 200 |
| observaciones | string | no | máx. largo 5000 |

### servicios.ampliar_orden_de_compra

Tipo: escritura. Usa la IA del sistema: no.

Amplía la orden de compra vigente con un monto adicional sin IVA; si trae nueva fecha de fin, mueve la vigencia del servicio. El documento es opcional.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| ordenId | string | sí | máx. largo 64 |
| numero | string | no | máx. largo 40 |
| fecha | string | no | máx. largo 10 |
| importe | number o string | no |  |
| importeMoneda | string | no | máx. largo 10 |
| nuevaFechaFin | string | no | máx. largo 10 |
| observaciones | string | no | máx. largo 5000 |

### servicios.anular_ampliacion_de_orden

Tipo: destructiva. Usa la IA del sistema: no.

Anula una ampliación de una orden de compra (baja lógica); la fecha de fin no se revierte. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| ampliacionId | string | sí | máx. largo 64 |

### servicios.cambiar_tipo_de_cambio_de_orden

Tipo: escritura. Usa la IA del sistema: no.

Completa o cambia el tipo de cambio (pesos por dólar) de una orden de compra ya cargada, con su fuente. Obligatorio si es en dólares; no va si es en pesos.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| ordenId | string | sí | máx. largo 64 |
| cambio | number o string | no |  |
| cambioFuente | string | no | máx. largo 200 |

### servicios.anular_orden_de_compra

Tipo: destructiva. Usa la IA del sistema: no.

Anula una orden de compra (baja lógica); se rechaza si tiene facturas vigentes. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| ordenId | string | sí | máx. largo 64 |

### servicios.cargar_factura

Tipo: escritura. Usa la IA del sistema: no.

Carga una factura de un servicio: letra, punto de venta, número, fecha, vencimiento, importe sin IVA con su moneda (y tipo de cambio si es en dólares), IVA y orden de compra. En un servicio mensual pide el período (periodo, cualquier día del mes). El documento es opcional. Devuelve su id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| servicioId | string | sí | máx. largo 64 |
| letra | string | no | máx. largo 10 |
| puntoVenta | number o string | no |  |
| numeroComprobante | number o string | no |  |
| cae | string | no | máx. largo 40 |
| caeVencimiento | string | no | máx. largo 10 |
| fecha | string | no | máx. largo 10 |
| vencimiento | string | no | máx. largo 10 |
| importe | number o string | no |  |
| importeMoneda | string | no | máx. largo 10 |
| cambio | number o string | no |  |
| cambioFuente | string | no | máx. largo 200 |
| alicuota | string | no | máx. largo 10 |
| ordenCompraId | string | no | máx. largo 64 |
| periodo | string | no | máx. largo 10 |

### servicios.cargar_anticipo

Tipo: escritura. Usa la IA del sistema: no.

Carga un anticipo: una factura sin período, contra la orden de compra vigente. Mismos datos fiscales e importe que una factura. El documento es opcional. Devuelve su id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| servicioId | string | sí | máx. largo 64 |
| letra | string | no | máx. largo 10 |
| puntoVenta | number o string | no |  |
| numeroComprobante | number o string | no |  |
| cae | string | no | máx. largo 40 |
| caeVencimiento | string | no | máx. largo 10 |
| fecha | string | no | máx. largo 10 |
| vencimiento | string | no | máx. largo 10 |
| importe | number o string | no |  |
| importeMoneda | string | no | máx. largo 10 |
| cambio | number o string | no |  |
| cambioFuente | string | no | máx. largo 200 |
| alicuota | string | no | máx. largo 10 |
| ordenCompraId | string | no | máx. largo 64 |

### servicios.cambiar_tipo_de_cambio_de_factura

Tipo: escritura. Usa la IA del sistema: no.

Completa o cambia el tipo de cambio (pesos por dólar) de una factura ya cargada, con su fuente. Obligatorio si es en dólares; no va si es en pesos.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| facturaId | string | sí | máx. largo 64 |
| cambio | number o string | no |  |
| cambioFuente | string | no | máx. largo 200 |

### servicios.anular_factura

Tipo: destructiva. Usa la IA del sistema: no.

Anula una factura (baja lógica, con su documento): su número queda libre. Se rechaza si tiene cobros o notas de crédito. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| facturaId | string | sí | máx. largo 64 |

### servicios.cargar_ajuste

Tipo: escritura. Usa la IA del sistema: no.

Carga una nota de crédito, una nota de débito o una factura adicional de un servicio (ajuste). Las notas piden el comprobante asociado. Con desdeAjusteId se emite el comprobante de un ajuste de facturación aprobado (recargo o descuento) y queda ligado a él. El documento es opcional.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| servicioId | string | sí | máx. largo 64 |
| ajuste | `nota_credito` \| `nota_debito` \| `adicional` | sí |  |
| desdeAjusteId | string | no | máx. largo 64 |
| comprobanteAsociadoId | string | no | máx. largo 64 |
| letra | string | no | máx. largo 10 |
| puntoVenta | number o string | no |  |
| numeroComprobante | number o string | no |  |
| cae | string | no | máx. largo 40 |
| caeVencimiento | string | no | máx. largo 10 |
| fecha | string | no | máx. largo 10 |
| vencimiento | string | no | máx. largo 10 |
| importe | number o string | no |  |
| importeMoneda | string | no | máx. largo 10 |
| cambio | number o string | no |  |
| cambioFuente | string | no | máx. largo 200 |
| alicuota | string | no | máx. largo 10 |

### servicios.anular_ajuste

Tipo: destructiva. Usa la IA del sistema: no.

Anula una nota de crédito, una de débito o una factura adicional, con el motivo de la anulación. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| ajusteId | string | sí | máx. largo 64 |
| motivo | string | no | máx. largo 500 |

### servicios.proponer_ajuste_de_facturacion

Tipo: escritura. Usa la IA del sistema: no.

Propone un recargo o un descuento sobre la facturación de un servicio: clase, concepto, motivo y el importe sin IVA (o cantidad por precio unitario). Queda pendiente hasta que un administrador lo apruebe o lo rechace. El documento es opcional.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| servicioId | string | sí | máx. largo 64 |
| clase | string | no | máx. largo 40 |
| concepto | string | no | máx. largo 500 |
| cantidad | string | no | máx. largo 60 |
| precioUnitario | string | no | máx. largo 40 |
| importe | string | no | máx. largo 40 |
| motivo | string | no | máx. largo 5000 |

### servicios.aprobar_ajuste_de_facturacion

Tipo: escritura. Usa la IA del sistema: no.

Aprueba un recargo o descuento propuesto. Solo para administradores.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| ajusteDeFacturacionId | string | sí | máx. largo 64 |

### servicios.rechazar_ajuste_de_facturacion

Tipo: destructiva. Usa la IA del sistema: no.

Rechaza un recargo o descuento propuesto, con el motivo del rechazo (obligatorio). Solo para administradores. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| ajusteDeFacturacionId | string | sí | máx. largo 64 |
| motivo | string | no | máx. largo 500 |

### servicios.anular_ajuste_de_facturacion

Tipo: destructiva. Usa la IA del sistema: no.

Anula un recargo o descuento propuesto que todavía está pendiente; solo quien lo cargó. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| ajusteDeFacturacionId | string | sí | máx. largo 64 |

### servicios.cobrar_factura

Tipo: escritura. Usa la IA del sistema: no.

Registra el cobro de una factura: fecha, importe en la moneda de la factura, cuenta donde entra, tipo de cambio si la cuenta es de otra moneda, número de orden de pago y observaciones. Las retenciones van en la lista retenciones (tipo, jurisdicción, importe, certificado). El documento de la orden de pago es opcional y va como adjunto. Para cobrar en una cuenta cartera, cargá chequeFormato (fisico o echeq), chequeNumero, chequeBanco, chequeFechaPago, chequeCuitLibrador opcional y chequeFechaEmision opcional (por defecto la fecha del cobro).

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| facturaId | string | sí | máx. largo 64 |
| fecha | string | no | máx. largo 10 |
| importe | string | no | máx. largo 40 |
| cuentaId | string | no | máx. largo 64 |
| tipoDeCambio | string | no | máx. largo 40 |
| fuenteDelCambio | string | no | máx. largo 200 |
| ordenPagoNumero | string | no | máx. largo 80 |
| observaciones | string | no | máx. largo 5000 |
| retencion | string | no | máx. largo 40 |
| retenciones | lista de object | no | máx. elementos 50 |
| chequeFormato | string | no | máx. largo 10 |
| chequeNumero | string | no | máx. largo 40 |
| chequeBanco | string | no | máx. largo 80 |
| chequeCuitLibrador | string | no | máx. largo 13 |
| chequeFechaEmision | string | no | máx. largo 10 |
| chequeFechaPago | string | no | máx. largo 10 |

### servicios.anular_cobro

Tipo: destructiva. Usa la IA del sistema: no.

Anula un cobro (baja lógica, con el documento de su orden de pago): el saldo de la factura vuelve. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| cobroId | string | sí | máx. largo 64 |

### servicios.cambiar_modalidad_de_facturacion

Tipo: escritura. Usa la IA del sistema: no.

Elige o cambia la modalidad de facturación de un servicio. En mensual pide la cuota mensual sin IVA y el mes de inicio (desde); al cambiar se dan de baja las cuotas que tenía.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| servicioId | string | sí | máx. largo 64 |
| modalidad | string | no | máx. largo 40 |
| cuota | string | no | máx. largo 40 |
| desde | string | no | máx. largo 10 |

### servicios.ajustar_cuota

Tipo: escritura. Usa la IA del sistema: no.

Registra un ajuste de la cuota mensual de un servicio mensual: la cuota nueva sin IVA y el mes desde el que rige.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| servicioId | string | sí | máx. largo 64 |
| cuota | string | no | máx. largo 40 |
| desde | string | no | máx. largo 10 |

### tipo_de_cambio.cotizacion_del_dia

Tipo: lectura. Usa la IA del sistema: no.

Trae la cotización del dólar del día (billete o divisa) para cargar el tipo de cambio de un comprobante: valor listo para el campo, fecha y fuente. Devuelve null si no se pudo traer.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| fuente | `billete` \| `divisa` | sí |  |

### servicios.listar

Tipo: lectura. Usa la IA del sistema: no.

Lista los servicios (lo que muestran el tablero y la tabla de Servicios) con su etapa, días en ella, cliente, responsable, importe y el aviso más urgente. Filtros: ver (activos, cerrados o todos), buscar, clienteId, responsable, tipo y, para los cerrados, el período (desde y hasta, aaaa-mm). Devuelve también las opciones de cada filtro.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| ver | `activos` \| `cerrados` \| `todos` | no |  |
| buscar | string | no | máx. largo 200 |
| clienteId | string | no | máx. largo 64 |
| responsable | string | no | máx. largo 64 |
| tipo | string | no | máx. largo 64 |
| desde | string | no | máx. largo 7 |
| hasta | string | no | máx. largo 7 |
| mes | string | no | máx. largo 7 |

### servicios.ver

Tipo: lectura. Usa la IA del sistema: no.

Trae todo lo de un servicio en una sola salida: datos, etapa e historial, sitios, cotizaciones, documentos de alcance, órdenes de compra con su saldo, facturas, cobranza y avance, ajustes y ajustes de facturación, facturación, hitos y recursos, vencimientos y sucesos.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| servicioId | string | sí | máx. largo 64 |

### servicios.por_cobrar

Tipo: lectura. Usa la IA del sistema: no.

Lista las facturas con saldo por cobrar (lo que muestra «Por cobrar»), por vencimiento o por la columna que se pida (orden: vencimiento, factura, servicio, cliente; direccion: asc o desc), con lo vencido y los saldos por moneda. Filtros: cliente (id) y vencidos (solo lo vencido).

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| orden | `vencimiento` \| `factura` \| `servicio` \| `cliente` | no |  |
| direccion | `asc` \| `desc` | no |  |
| cliente | string | no | máx. largo 64 |
| vencidos | boolean o string | no |  |

### servicios.registrar_suceso

Tipo: escritura. Usa la IA del sistema: no.

Carga un suceso (una observación o situación con fecha y tipo) de un cliente: de uno de sus servicios si se pasa servicioId, o suelto del cliente si no. Pide el id del cliente; el servicio tiene que ser de ese cliente y estar en una etapa que admita sucesos.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| clienteId | string | sí | máx. largo 64 |
| servicioId | string | no | máx. largo 64 |
| fecha | string | no | máx. largo 10 |
| texto | string | no | máx. largo 5000 |
| tipo | string | no | máx. largo 40 |

### servicios.anular_suceso

Tipo: destructiva. Usa la IA del sistema: no.

Anula un suceso (baja lógica) con su motivo. Se indica de dónde es con servicioId (el de un servicio) o con clienteId (una situación suelta de ese cliente), uno solo de los dos. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| sucesoId | string | sí | máx. largo 64 |
| servicioId | string | no | máx. largo 64 |
| clienteId | string | no | máx. largo 64 |
| motivo | string | no | máx. largo 5000 |

### servicios.cargar_hito

Tipo: escritura. Usa la IA del sistema: no.

Agrega un hito (un paso a cumplir) al final de la lista de un servicio. Pide el id del servicio y el texto del hito.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| texto | string | no | máx. largo 500 |
| cobro | `importe` \| `porcentaje` | no |  |
| cobroMoneda | `ARS` \| `USD` | no |  |
| cobroImporte | string | no | máx. largo 500 |
| cobroPorcentaje | string | no | máx. largo 500 |
| servicioId | string | sí | máx. largo 64 |

### servicios.editar_hito

Tipo: escritura. Usa la IA del sistema: no.

Cambia el texto de un hito que todavía no está realizado. Pide el id del hito.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| texto | string | no | máx. largo 500 |
| cobro | `importe` \| `porcentaje` | no |  |
| cobroMoneda | `ARS` \| `USD` | no |  |
| cobroImporte | string | no | máx. largo 500 |
| cobroPorcentaje | string | no | máx. largo 500 |
| hitoId | string | sí | máx. largo 64 |

### servicios.quitar_hito

Tipo: destructiva. Usa la IA del sistema: no.

Quita un hito de la lista de un servicio (baja lógica); no se puede si ya está realizado. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| hitoId | string | sí | máx. largo 64 |

### servicios.marcar_hito

Tipo: escritura. Usa la IA del sistema: no.

Tilda un hito como realizado (con la fecha de hoy y quien lo tilda) o lo destilda, según realizado sea verdadero o falso.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| hitoId | string | sí | máx. largo 64 |
| realizado | boolean | sí |  |

### servicios.destildar_hito_con_motivo

Tipo: escritura. Usa la IA del sistema: no.

Destilda un hito realizado y deja el motivo como observación del servicio (un suceso con la fecha de hoy). Pide el servicio, su cliente, el hito, el texto del hito y el motivo.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| servicioId | string | sí | máx. largo 64 |
| clienteId | string | sí | máx. largo 64 |
| hitoId | string | sí | máx. largo 64 |
| texto | string | no | máx. largo 500 |
| motivo | string | no | máx. largo 5000 |

### servicios.ordenar_hito

Tipo: escritura. Usa la IA del sistema: no.

Sube o baja un hito un lugar en la lista (sentido: subir o bajar); no se puede si ya está realizado.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| hitoId | string | sí | máx. largo 64 |
| sentido | `subir` \| `bajar` | sí |  |

### servicios.aplicar_plantilla_de_hitos

Tipo: escritura. Usa la IA del sistema: no.

Copia al final de los hitos de un servicio los de la plantilla elegida (plantilla es su id). Quedan como hitos propios: cambiar la plantilla después no los toca.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| servicioId | string | sí | máx. largo 64 |
| plantilla | string | no | máx. largo 64 |

### servicios.aplicar_plantilla_de_recursos

Tipo: escritura. Usa la IA del sistema: no.

Copia al final de los recursos de un servicio los de la plantilla elegida (plantilla es su id), sin fechas. Quedan como recursos propios: cambiar la plantilla después no los toca.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| servicioId | string | sí | máx. largo 64 |
| plantilla | string | no | máx. largo 64 |

### servicios.cargar_recurso

Tipo: escritura. Usa la IA del sistema: no.

Agrega un recurso (persona, equipo o material) a un servicio: tipo, descripción, cantidad y fechas desde y hasta. Pide el id del servicio.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| tipo | `persona` \| `equipo` \| `material` | no |  |
| descripcion | string | no | máx. largo 500 |
| cantidad | string | no | máx. largo 500 |
| desde | string | no | máx. largo 10 |
| hasta | string | no | máx. largo 10 |
| servicioId | string | sí | máx. largo 64 |

### servicios.editar_recurso

Tipo: escritura. Usa la IA del sistema: no.

Cambia los datos de un recurso de un servicio, con las mismas reglas del alta. Pide el id del recurso.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| tipo | `persona` \| `equipo` \| `material` | no |  |
| descripcion | string | no | máx. largo 500 |
| cantidad | string | no | máx. largo 500 |
| desde | string | no | máx. largo 10 |
| hasta | string | no | máx. largo 10 |
| recursoId | string | sí | máx. largo 64 |

### servicios.quitar_recurso

Tipo: destructiva. Usa la IA del sistema: no.

Quita un recurso de la lista de un servicio (baja lógica). Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| recursoId | string | sí | máx. largo 64 |

### servicios.cotizar_renovacion

Tipo: escritura. Usa la IA del sistema: no.

Cotiza la renovación de un vencimiento pendiente: crea el servicio nuevo que la cubre y devuelve su id (servicioId).

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| vencimientoId | string | sí | máx. largo 64 |

### servicios.cargar_vencimiento

Tipo: escritura. Usa la IA del sistema: no.

Carga a mano un vencimiento de un servicio: fecha en que vence y descripción. Pide el id del servicio.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| fecha | string | no | máx. largo 10 |
| descripcion | string | no | máx. largo 500 |
| servicioId | string | sí | máx. largo 64 |

### servicios.corregir_fecha_de_vencimiento

Tipo: escritura. Usa la IA del sistema: no.

Corrige la fecha de un vencimiento que todavía está pendiente. Pide el id del vencimiento y la fecha nueva.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| fecha | string | no | máx. largo 10 |
| vencimientoId | string | sí | máx. largo 64 |

### servicios.descartar_vencimiento

Tipo: destructiva. Usa la IA del sistema: no.

Descarta un vencimiento pendiente, con su motivo. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| motivo | string | no | máx. largo 500 |
| vencimientoId | string | sí | máx. largo 64 |

### servicios.cargar_camion

Tipo: escritura. Usa la IA del sistema: no.

Agrega al servicio un camión del padrón del cliente (camionId es su id), con las cuatro inspecciones. Con camionId igual a «nuevo» da de alta antes el camión con los datos del catálogo de camiones (patente, marca, año, capacidad, etc.) y lo agrega.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| tipo | `semi_con_cisterna` \| `chasis` \| `otro` | no |  |
| patenteTractor | string | no | máx. largo 500 |
| marcaTractor | string | no | máx. largo 500 |
| anioTractor | number o string | no |  |
| patenteCisterna | string | no | máx. largo 500 |
| marcaCisterna | string | no | máx. largo 500 |
| anioCisterna | number o string | no |  |
| capacidadLitros | number o string | no |  |
| observaciones | string | no | máx. largo 5000 |
| servicioId | string | sí | máx. largo 64 |
| camionId | string | no | máx. largo 64 |

### servicios.cambiar_inspecciones_de_camion

Tipo: escritura. Usa la IA del sistema: no.

Deja tildadas exactamente las inspecciones indicadas en un camión del servicio (camionDelServicioId es el id de la fila del camión en el servicio, no el del padrón).

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| camionDelServicioId | string | sí | máx. largo 64 |
| inspecciones | lista de string | sí | máx. elementos 50 |

### servicios.quitar_camion

Tipo: destructiva. Usa la IA del sistema: no.

Quita un camión del servicio (sigue en el padrón del cliente). camionDelServicioId es el id de la fila del camión en el servicio. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| camionDelServicioId | string | sí | máx. largo 64 |

### grupos.crear

Tipo: escritura. Usa la IA del sistema: no.

Da de alta un registro de Grupos. Los campos obligatorios y sus reglas son los del formulario de la pantalla. Devuelve el id del registro creado.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| nombre | string | no | máx. largo 500 |
| observaciones | string | no | máx. largo 5000 |

### grupos.editar

Tipo: escritura. Usa la IA del sistema: no.

Cambia un registro de Grupos por su id. Se envían todos los campos, como en el formulario de edición de la pantalla. Devuelve el id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| nombre | string | no | máx. largo 500 |
| observaciones | string | no | máx. largo 5000 |
| id | string | sí | máx. largo 64 |

### grupos.dar_de_baja

Tipo: destructiva. Usa la IA del sistema: no.

Da de baja un registro de Grupos por su id (baja lógica). No se puede si otro registro lo usa. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### grupos.listar

Tipo: lectura. Usa la IA del sistema: no.

Lista los registros de Grupos, con búsqueda, orden, página y los filtros de la pantalla. Devuelve las columnas del listado, el total y las filas con su id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| buscar | string | no | máx. largo 100 |
| orden | string | no | máx. largo 40 |
| direccion | `asc` \| `desc` | no |  |
| pagina | integer o string | no |  |
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| desde | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| hasta | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |

### grupos.ver

Tipo: lectura. Usa la IA del sistema: no.

Muestra un registro de Grupos por su id, con los valores de los campos como los muestra el formulario de edición.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### clientes.crear

Tipo: escritura. Usa la IA del sistema: no.

Da de alta un registro de Clientes y proveedores. Los campos obligatorios y sus reglas son los del formulario de la pantalla. Devuelve el id del registro creado.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| razonSocial | string | no | máx. largo 500 |
| cuit | string | no | máx. largo 500 |
| condicionIva | `responsable_inscripto` \| `monotributo` \| `exento` \| `consumidor_final` \| `no_alcanzado` | no |  |
| domicilio | string | no | máx. largo 500 |
| localidad | string | no | máx. largo 500 |
| provincia | `ciudad_autonoma_de_buenos_aires` \| `buenos_aires` \| `catamarca` \| `chaco` \| `chubut` \| `cordoba` \| `corrientes` \| `entre_rios` \| `formosa` \| `jujuy` \| `la_pampa` \| `la_rioja` \| `mendoza` \| `misiones` \| `neuquen` \| `rio_negro` \| `salta` \| `san_juan` \| `san_luis` \| `santa_cruz` \| `santa_fe` \| `santiago_del_estero` \| `tierra_del_fuego` \| `tucuman` | no |  |
| codigoPostal | string | no | máx. largo 500 |
| esCliente | boolean o `si` \| `on` \| `true` \| `false` \| `` | no |  |
| nombreCorto | string | no | máx. largo 500 |
| grupoId | string | no | máx. largo 64 |
| contactoNombre | string | no | máx. largo 500 |
| contactoTelefono | string | no | máx. largo 500 |
| contactoEmail | string | no | máx. largo 500 |
| emailFacturacion | string | no | máx. largo 500 |
| observaciones | string | no | máx. largo 5000 |

### clientes.editar

Tipo: escritura. Usa la IA del sistema: no.

Cambia un registro de Clientes y proveedores por su id. Se envían todos los campos, como en el formulario de edición de la pantalla. Devuelve el id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| razonSocial | string | no | máx. largo 500 |
| cuit | string | no | máx. largo 500 |
| condicionIva | `responsable_inscripto` \| `monotributo` \| `exento` \| `consumidor_final` \| `no_alcanzado` | no |  |
| domicilio | string | no | máx. largo 500 |
| localidad | string | no | máx. largo 500 |
| provincia | `ciudad_autonoma_de_buenos_aires` \| `buenos_aires` \| `catamarca` \| `chaco` \| `chubut` \| `cordoba` \| `corrientes` \| `entre_rios` \| `formosa` \| `jujuy` \| `la_pampa` \| `la_rioja` \| `mendoza` \| `misiones` \| `neuquen` \| `rio_negro` \| `salta` \| `san_juan` \| `san_luis` \| `santa_cruz` \| `santa_fe` \| `santiago_del_estero` \| `tierra_del_fuego` \| `tucuman` | no |  |
| codigoPostal | string | no | máx. largo 500 |
| esCliente | boolean o `si` \| `on` \| `true` \| `false` \| `` | no |  |
| nombreCorto | string | no | máx. largo 500 |
| grupoId | string | no | máx. largo 64 |
| contactoNombre | string | no | máx. largo 500 |
| contactoTelefono | string | no | máx. largo 500 |
| contactoEmail | string | no | máx. largo 500 |
| emailFacturacion | string | no | máx. largo 500 |
| observaciones | string | no | máx. largo 5000 |
| id | string | sí | máx. largo 64 |

### clientes.dar_de_baja

Tipo: destructiva. Usa la IA del sistema: no.

Da de baja un registro de Clientes y proveedores por su id (baja lógica). No se puede si otro registro lo usa. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### clientes.listar

Tipo: lectura. Usa la IA del sistema: no.

Lista los registros de Clientes y proveedores, con búsqueda, orden, página y los filtros de la pantalla. Devuelve las columnas del listado, el total y las filas con su id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| buscar | string | no | máx. largo 100 |
| orden | string | no | máx. largo 40 |
| direccion | `asc` \| `desc` | no |  |
| pagina | integer o string | no |  |
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| desde | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| hasta | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |

### clientes.ver

Tipo: lectura. Usa la IA del sistema: no.

Muestra un registro de Clientes y proveedores por su id, con los valores de los campos como los muestra el formulario de edición.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### proveedores.crear

Tipo: escritura. Usa la IA del sistema: no.

Da de alta un registro de Proveedores. Los campos obligatorios y sus reglas son los del formulario de la pantalla. Devuelve el id del registro creado.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| razonSocial | string | no | máx. largo 500 |
| nombreCorto | string | no | máx. largo 500 |
| cuit | string | no | máx. largo 500 |
| rubro | string | no | máx. largo 500 |
| contacto | string | no | máx. largo 500 |
| email | string | no | máx. largo 500 |
| telefono | string | no | máx. largo 500 |
| condicionIva | `responsable_inscripto` \| `monotributo` \| `exento` \| `consumidor_final` \| `no_alcanzado` | no |  |
| delExterior | boolean o `si` \| `on` \| `true` \| `false` \| `` | no |  |
| clienteId | string | no | máx. largo 64 |
| observaciones | string | no | máx. largo 5000 |
| paraRevisar | boolean o `si` \| `on` \| `true` \| `false` \| `` | no |  |

### proveedores.editar

Tipo: escritura. Usa la IA del sistema: no.

Cambia un registro de Proveedores por su id. Se envían todos los campos, como en el formulario de edición de la pantalla. Devuelve el id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| razonSocial | string | no | máx. largo 500 |
| nombreCorto | string | no | máx. largo 500 |
| cuit | string | no | máx. largo 500 |
| rubro | string | no | máx. largo 500 |
| contacto | string | no | máx. largo 500 |
| email | string | no | máx. largo 500 |
| telefono | string | no | máx. largo 500 |
| condicionIva | `responsable_inscripto` \| `monotributo` \| `exento` \| `consumidor_final` \| `no_alcanzado` | no |  |
| delExterior | boolean o `si` \| `on` \| `true` \| `false` \| `` | no |  |
| clienteId | string | no | máx. largo 64 |
| observaciones | string | no | máx. largo 5000 |
| paraRevisar | boolean o `si` \| `on` \| `true` \| `false` \| `` | no |  |
| id | string | sí | máx. largo 64 |

### proveedores.dar_de_baja

Tipo: destructiva. Usa la IA del sistema: no.

Da de baja un registro de Proveedores por su id (baja lógica). No se puede si otro registro lo usa. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### proveedores.listar

Tipo: lectura. Usa la IA del sistema: no.

Lista los registros de Proveedores, con búsqueda, orden, página y los filtros de la pantalla. Devuelve las columnas del listado, el total y las filas con su id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| buscar | string | no | máx. largo 100 |
| orden | string | no | máx. largo 40 |
| direccion | `asc` \| `desc` | no |  |
| pagina | integer o string | no |  |
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| desde | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| hasta | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |

### proveedores.ver

Tipo: lectura. Usa la IA del sistema: no.

Muestra un registro de Proveedores por su id, con los valores de los campos como los muestra el formulario de edición.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### sitios.crear

Tipo: escritura. Usa la IA del sistema: no.

Da de alta un registro de Sitios. Los campos obligatorios y sus reglas son los del formulario de la pantalla. Devuelve el id del registro creado.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| clienteId | string | no | máx. largo 64 |
| nombre | string | no | máx. largo 500 |
| provincia | `ciudad_autonoma_de_buenos_aires` \| `buenos_aires` \| `catamarca` \| `chaco` \| `chubut` \| `cordoba` \| `corrientes` \| `entre_rios` \| `formosa` \| `jujuy` \| `la_pampa` \| `la_rioja` \| `mendoza` \| `misiones` \| `neuquen` \| `rio_negro` \| `salta` \| `san_juan` \| `san_luis` \| `santa_cruz` \| `santa_fe` \| `santiago_del_estero` \| `tierra_del_fuego` \| `tucuman` | no |  |
| localidad | string | no | máx. largo 500 |
| direccion | string | no | máx. largo 500 |
| latitud | number o string | no |  |
| longitud | number o string | no |  |
| cantidadTanques | number o string | no |  |
| capacidadTotalLitros | number o string | no |  |
| observaciones | string | no | máx. largo 5000 |

### sitios.editar

Tipo: escritura. Usa la IA del sistema: no.

Cambia un registro de Sitios por su id. Se envían todos los campos, como en el formulario de edición de la pantalla. Devuelve el id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| clienteId | string | no | máx. largo 64 |
| nombre | string | no | máx. largo 500 |
| provincia | `ciudad_autonoma_de_buenos_aires` \| `buenos_aires` \| `catamarca` \| `chaco` \| `chubut` \| `cordoba` \| `corrientes` \| `entre_rios` \| `formosa` \| `jujuy` \| `la_pampa` \| `la_rioja` \| `mendoza` \| `misiones` \| `neuquen` \| `rio_negro` \| `salta` \| `san_juan` \| `san_luis` \| `santa_cruz` \| `santa_fe` \| `santiago_del_estero` \| `tierra_del_fuego` \| `tucuman` | no |  |
| localidad | string | no | máx. largo 500 |
| direccion | string | no | máx. largo 500 |
| latitud | number o string | no |  |
| longitud | number o string | no |  |
| cantidadTanques | number o string | no |  |
| capacidadTotalLitros | number o string | no |  |
| observaciones | string | no | máx. largo 5000 |
| id | string | sí | máx. largo 64 |

### sitios.dar_de_baja

Tipo: destructiva. Usa la IA del sistema: no.

Da de baja un registro de Sitios por su id (baja lógica). No se puede si otro registro lo usa. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### sitios.listar

Tipo: lectura. Usa la IA del sistema: no.

Lista los registros de Sitios, con búsqueda, orden, página y los filtros de la pantalla. Devuelve las columnas del listado, el total y las filas con su id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| buscar | string | no | máx. largo 100 |
| orden | string | no | máx. largo 40 |
| direccion | `asc` \| `desc` | no |  |
| pagina | integer o string | no |  |
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| desde | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| hasta | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |

### sitios.ver

Tipo: lectura. Usa la IA del sistema: no.

Muestra un registro de Sitios por su id, con los valores de los campos como los muestra el formulario de edición.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### camiones.crear

Tipo: escritura. Usa la IA del sistema: no.

Da de alta un registro de Camiones. Los campos obligatorios y sus reglas son los del formulario de la pantalla. Devuelve el id del registro creado.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| clienteId | string | no | máx. largo 64 |
| tipo | `semi_con_cisterna` \| `chasis` \| `otro` | no |  |
| patenteTractor | string | no | máx. largo 500 |
| marcaTractor | string | no | máx. largo 500 |
| anioTractor | number o string | no |  |
| patenteCisterna | string | no | máx. largo 500 |
| marcaCisterna | string | no | máx. largo 500 |
| anioCisterna | number o string | no |  |
| capacidadLitros | number o string | no |  |
| observaciones | string | no | máx. largo 5000 |

### camiones.editar

Tipo: escritura. Usa la IA del sistema: no.

Cambia un registro de Camiones por su id. Se envían todos los campos, como en el formulario de edición de la pantalla. Devuelve el id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| clienteId | string | no | máx. largo 64 |
| tipo | `semi_con_cisterna` \| `chasis` \| `otro` | no |  |
| patenteTractor | string | no | máx. largo 500 |
| marcaTractor | string | no | máx. largo 500 |
| anioTractor | number o string | no |  |
| patenteCisterna | string | no | máx. largo 500 |
| marcaCisterna | string | no | máx. largo 500 |
| anioCisterna | number o string | no |  |
| capacidadLitros | number o string | no |  |
| observaciones | string | no | máx. largo 5000 |
| id | string | sí | máx. largo 64 |

### camiones.dar_de_baja

Tipo: destructiva. Usa la IA del sistema: no.

Da de baja un registro de Camiones por su id (baja lógica). No se puede si otro registro lo usa. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### camiones.listar

Tipo: lectura. Usa la IA del sistema: no.

Lista los registros de Camiones, con búsqueda, orden, página y los filtros de la pantalla. Devuelve las columnas del listado, el total y las filas con su id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| buscar | string | no | máx. largo 100 |
| orden | string | no | máx. largo 40 |
| direccion | `asc` \| `desc` | no |  |
| pagina | integer o string | no |  |
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| desde | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| hasta | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |

### camiones.ver

Tipo: lectura. Usa la IA del sistema: no.

Muestra un registro de Camiones por su id, con los valores de los campos como los muestra el formulario de edición.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### tipos_de_servicio.crear

Tipo: escritura. Usa la IA del sistema: no.

Da de alta un registro de Tipos de servicio. Los campos obligatorios y sus reglas son los del formulario de la pantalla. Devuelve el id del registro creado.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| nombre | string | no | máx. largo 500 |
| descripcion | string | no | máx. largo 5000 |
| modalidad | `puntual` \| `recurrente` | no |  |
| vencimientoMeses | number o string | no |  |
| vencimientoMesesAntiguos | number o string | no |  |
| antiguedadCorteAnios | number o string | no |  |
| activo | boolean o `si` \| `on` \| `true` \| `false` \| `` | no |  |

### tipos_de_servicio.editar

Tipo: escritura. Usa la IA del sistema: no.

Cambia un registro de Tipos de servicio por su id. Se envían todos los campos, como en el formulario de edición de la pantalla. Devuelve el id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| nombre | string | no | máx. largo 500 |
| descripcion | string | no | máx. largo 5000 |
| modalidad | `puntual` \| `recurrente` | no |  |
| vencimientoMeses | number o string | no |  |
| vencimientoMesesAntiguos | number o string | no |  |
| antiguedadCorteAnios | number o string | no |  |
| activo | boolean o `si` \| `on` \| `true` \| `false` \| `` | no |  |
| id | string | sí | máx. largo 64 |

### tipos_de_servicio.dar_de_baja

Tipo: destructiva. Usa la IA del sistema: no.

Da de baja un registro de Tipos de servicio por su id (baja lógica). No se puede si otro registro lo usa. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### tipos_de_servicio.listar

Tipo: lectura. Usa la IA del sistema: no.

Lista los registros de Tipos de servicio, con búsqueda, orden, página y los filtros de la pantalla. Devuelve las columnas del listado, el total y las filas con su id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| buscar | string | no | máx. largo 100 |
| orden | string | no | máx. largo 40 |
| direccion | `asc` \| `desc` | no |  |
| pagina | integer o string | no |  |
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| desde | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| hasta | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |

### tipos_de_servicio.ver

Tipo: lectura. Usa la IA del sistema: no.

Muestra un registro de Tipos de servicio por su id, con los valores de los campos como los muestra el formulario de edición.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### centros_de_costo.crear

Tipo: escritura. Usa la IA del sistema: no.

Da de alta un registro de Centros de costo. Los campos obligatorios y sus reglas son los del formulario de la pantalla. Devuelve el id del registro creado.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| nombre | string | no | máx. largo 500 |
| clase | `proyecto` \| `gestion_administrativa` \| `fuera_de_rentabilidad` | no |  |
| descripcion | string | no | máx. largo 5000 |
| activo | boolean o `si` \| `on` \| `true` \| `false` \| `` | no |  |

### centros_de_costo.editar

Tipo: escritura. Usa la IA del sistema: no.

Cambia un registro de Centros de costo por su id. Se envían todos los campos, como en el formulario de edición de la pantalla. Devuelve el id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| nombre | string | no | máx. largo 500 |
| clase | `proyecto` \| `gestion_administrativa` \| `fuera_de_rentabilidad` | no |  |
| descripcion | string | no | máx. largo 5000 |
| activo | boolean o `si` \| `on` \| `true` \| `false` \| `` | no |  |
| id | string | sí | máx. largo 64 |

### centros_de_costo.dar_de_baja

Tipo: destructiva. Usa la IA del sistema: no.

Da de baja un registro de Centros de costo por su id (baja lógica). No se puede si otro registro lo usa. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### centros_de_costo.listar

Tipo: lectura. Usa la IA del sistema: no.

Lista los registros de Centros de costo, con búsqueda, orden, página y los filtros de la pantalla. Devuelve las columnas del listado, el total y las filas con su id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| buscar | string | no | máx. largo 100 |
| orden | string | no | máx. largo 40 |
| direccion | `asc` \| `desc` | no |  |
| pagina | integer o string | no |  |
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| desde | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| hasta | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |

### centros_de_costo.ver

Tipo: lectura. Usa la IA del sistema: no.

Muestra un registro de Centros de costo por su id, con los valores de los campos como los muestra el formulario de edición.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### cuentas.crear

Tipo: escritura. Usa la IA del sistema: no.

Da de alta un registro de Cuentas. Los campos obligatorios y sus reglas son los del formulario de la pantalla. Devuelve el id del registro creado.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| nombre | string | no | máx. largo 500 |
| tipo | `banco` \| `cartera` \| `efectivo` \| `socios` | no |  |
| moneda | `ARS` \| `USD` | no |  |
| observaciones | string | no | máx. largo 5000 |
| proveedorId | string | no | máx. largo 64 |
| activa | boolean o `si` \| `on` \| `true` \| `false` \| `` | no |  |

### cuentas.editar

Tipo: escritura. Usa la IA del sistema: no.

Cambia un registro de Cuentas por su id. Se envían todos los campos, como en el formulario de edición de la pantalla. Devuelve el id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| nombre | string | no | máx. largo 500 |
| tipo | `banco` \| `cartera` \| `efectivo` \| `socios` | no |  |
| moneda | `ARS` \| `USD` | no |  |
| observaciones | string | no | máx. largo 5000 |
| proveedorId | string | no | máx. largo 64 |
| activa | boolean o `si` \| `on` \| `true` \| `false` \| `` | no |  |
| id | string | sí | máx. largo 64 |

### cuentas.dar_de_baja

Tipo: destructiva. Usa la IA del sistema: no.

Da de baja un registro de Cuentas por su id (baja lógica). No se puede si otro registro lo usa. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### cuentas.listar

Tipo: lectura. Usa la IA del sistema: no.

Lista los registros de Cuentas, con búsqueda, orden, página y los filtros de la pantalla. Devuelve las columnas del listado, el total y las filas con su id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| buscar | string | no | máx. largo 100 |
| orden | string | no | máx. largo 40 |
| direccion | `asc` \| `desc` | no |  |
| pagina | integer o string | no |  |
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| desde | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| hasta | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |

### cuentas.ver

Tipo: lectura. Usa la IA del sistema: no.

Muestra un registro de Cuentas por su id, con los valores de los campos como los muestra el formulario de edición.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### egresos.crear

Tipo: escritura. Usa la IA del sistema: no.

Da de alta un egreso. Los campos obligatorios y sus reglas son los del formulario de la pantalla. Puede traer el detalle fiscal (tipoComprobante, puntoVenta, numeroComprobanteFiscal, periodoFiscal aaaa-mm y lineas del desglose, con las mismas reglas que egresos.guardar_detalle_fiscal); si trae líneas, tienen que cerrar con el importe o no se crea. Devuelve el id del egreso creado y, si es un comprobante fiscal sin su archivo, avisos.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| fecha | string | no | máx. largo 10 |
| concepto | string | no | máx. largo 500 |
| centroCostoId | string | no | máx. largo 64 |
| servicioId | string | no | máx. largo 64 |
| proveedorId | string | no | máx. largo 64 |
| tipoComprobante | `factura_a` \| `factura_b` \| `factura_c` \| `nc_a` \| `nc_b` \| `nc_c` \| `nd_a` \| `nd_b` \| `nd_c` \| `ticket` \| `tique_factura_a` \| `liquidacion_a` \| `resumen_bancario` \| `recibo` \| `liquidacion` \| `factura_exterior` \| `sin_comprobante` | no |  |
| puntoVenta | number o string | no |  |
| numeroComprobanteFiscal | number o string | no |  |
| numeroComprobante | string | no | máx. largo 500 |
| periodoFiscal | string | no | máx. largo 500 |
| importe | number o string | no |  |
| importeMoneda | string | no | máx. largo 10 |
| cambio | number o string | no |  |
| cambioFuente | string | no | máx. largo 200 |
| vencimiento | string | no | máx. largo 10 |
| observaciones | string | no | máx. largo 5000 |
| lineas | lista de object | no | máx. elementos 100 |

### egresos.editar

Tipo: escritura. Usa la IA del sistema: no.

Cambia un registro de Egresos por su id. Se envían todos los campos, como en el formulario de edición de la pantalla. Devuelve el id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| fecha | string | no | máx. largo 10 |
| concepto | string | no | máx. largo 500 |
| centroCostoId | string | no | máx. largo 64 |
| servicioId | string | no | máx. largo 64 |
| proveedorId | string | no | máx. largo 64 |
| tipoComprobante | `factura_a` \| `factura_b` \| `factura_c` \| `nc_a` \| `nc_b` \| `nc_c` \| `nd_a` \| `nd_b` \| `nd_c` \| `ticket` \| `tique_factura_a` \| `liquidacion_a` \| `resumen_bancario` \| `recibo` \| `liquidacion` \| `factura_exterior` \| `sin_comprobante` | no |  |
| puntoVenta | number o string | no |  |
| numeroComprobanteFiscal | number o string | no |  |
| numeroComprobante | string | no | máx. largo 500 |
| periodoFiscal | string | no | máx. largo 500 |
| importe | number o string | no |  |
| importeMoneda | string | no | máx. largo 10 |
| cambio | number o string | no |  |
| cambioFuente | string | no | máx. largo 200 |
| vencimiento | string | no | máx. largo 10 |
| observaciones | string | no | máx. largo 5000 |
| id | string | sí | máx. largo 64 |

### egresos.dar_de_baja

Tipo: destructiva. Usa la IA del sistema: no.

Da de baja un registro de Egresos por su id (baja lógica). No se puede si otro registro lo usa. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### egresos.ver

Tipo: lectura. Usa la IA del sistema: no.

Muestra un registro de Egresos por su id, con los valores de los campos como los muestra el formulario de edición.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### gastos_recurrentes.crear

Tipo: escritura. Usa la IA del sistema: no.

Da de alta un registro de Gastos recurrentes. Los campos obligatorios y sus reglas son los del formulario de la pantalla. Devuelve el id del registro creado.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| concepto | string | no | máx. largo 500 |
| categoria | `servicio` \| `alquiler_equipo` \| `alquiler_vehiculo` \| `alquiler_oficina` \| `seguro` \| `impuesto` \| `abono` \| `otro` | no |  |
| proveedorId | string | no | máx. largo 64 |
| centroCostoId | string | no | máx. largo 64 |
| servicioId | string | no | máx. largo 64 |
| importe | number o string | no |  |
| importeMoneda | string | no | máx. largo 10 |
| importeEstimado | boolean o `si` \| `on` \| `true` \| `false` \| `` | no |  |
| frecuencia | `mensual` \| `bimestral` \| `trimestral` \| `anual` | no |  |
| diaDeVencimiento | number o string | no |  |
| desde | string | no | máx. largo 10 |
| hasta | string | no | máx. largo 10 |
| activo | boolean o `si` \| `on` \| `true` \| `false` \| `` | no |  |
| observaciones | string | no | máx. largo 5000 |

### gastos_recurrentes.editar

Tipo: escritura. Usa la IA del sistema: no.

Cambia un registro de Gastos recurrentes por su id. Se envían todos los campos, como en el formulario de edición de la pantalla. Devuelve el id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| concepto | string | no | máx. largo 500 |
| categoria | `servicio` \| `alquiler_equipo` \| `alquiler_vehiculo` \| `alquiler_oficina` \| `seguro` \| `impuesto` \| `abono` \| `otro` | no |  |
| proveedorId | string | no | máx. largo 64 |
| centroCostoId | string | no | máx. largo 64 |
| servicioId | string | no | máx. largo 64 |
| importe | number o string | no |  |
| importeMoneda | string | no | máx. largo 10 |
| importeEstimado | boolean o `si` \| `on` \| `true` \| `false` \| `` | no |  |
| frecuencia | `mensual` \| `bimestral` \| `trimestral` \| `anual` | no |  |
| diaDeVencimiento | number o string | no |  |
| desde | string | no | máx. largo 10 |
| hasta | string | no | máx. largo 10 |
| activo | boolean o `si` \| `on` \| `true` \| `false` \| `` | no |  |
| observaciones | string | no | máx. largo 5000 |
| id | string | sí | máx. largo 64 |

### gastos_recurrentes.dar_de_baja

Tipo: destructiva. Usa la IA del sistema: no.

Da de baja un registro de Gastos recurrentes por su id (baja lógica). No se puede si otro registro lo usa. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### gastos_recurrentes.listar

Tipo: lectura. Usa la IA del sistema: no.

Lista los registros de Gastos recurrentes, con búsqueda, orden, página y los filtros de la pantalla. Devuelve las columnas del listado, el total y las filas con su id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| buscar | string | no | máx. largo 100 |
| orden | string | no | máx. largo 40 |
| direccion | `asc` \| `desc` | no |  |
| pagina | integer o string | no |  |
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| desde | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| hasta | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |

### gastos_recurrentes.ver

Tipo: lectura. Usa la IA del sistema: no.

Muestra un registro de Gastos recurrentes por su id, con los valores de los campos como los muestra el formulario de edición.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### personal.crear

Tipo: escritura. Usa la IA del sistema: no.

Da de alta un registro de Personal. Los campos obligatorios y sus reglas son los del formulario de la pantalla. Devuelve el id del registro creado.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| nombre | string | no | máx. largo 500 |
| cuil | string | no | máx. largo 500 |
| puesto | string | no | máx. largo 500 |
| fechaIngreso | string | no | máx. largo 10 |
| modalidad | `relacion_de_dependencia` \| `monotributo` \| `eventual` | no |  |
| activo | boolean o `si` \| `on` \| `true` \| `false` \| `` | no |  |
| observaciones | string | no | máx. largo 5000 |

### personal.editar

Tipo: escritura. Usa la IA del sistema: no.

Cambia un registro de Personal por su id. Se envían todos los campos, como en el formulario de edición de la pantalla. Devuelve el id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| nombre | string | no | máx. largo 500 |
| cuil | string | no | máx. largo 500 |
| puesto | string | no | máx. largo 500 |
| fechaIngreso | string | no | máx. largo 10 |
| modalidad | `relacion_de_dependencia` \| `monotributo` \| `eventual` | no |  |
| activo | boolean o `si` \| `on` \| `true` \| `false` \| `` | no |  |
| observaciones | string | no | máx. largo 5000 |
| id | string | sí | máx. largo 64 |

### personal.dar_de_baja

Tipo: destructiva. Usa la IA del sistema: no.

Da de baja un registro de Personal por su id (baja lógica). No se puede si otro registro lo usa. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### personal.listar

Tipo: lectura. Usa la IA del sistema: no.

Lista los registros de Personal, con búsqueda, orden, página y los filtros de la pantalla. Devuelve las columnas del listado, el total y las filas con su id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| buscar | string | no | máx. largo 100 |
| orden | string | no | máx. largo 40 |
| direccion | `asc` \| `desc` | no |  |
| pagina | integer o string | no |  |
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| desde | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| hasta | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |

### personal.ver

Tipo: lectura. Usa la IA del sistema: no.

Muestra un registro de Personal por su id, con los valores de los campos como los muestra el formulario de edición.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### plantillas_de_hitos.crear

Tipo: escritura. Usa la IA del sistema: no.

Da de alta un registro de Plantillas de hitos. Los campos obligatorios y sus reglas son los del formulario de la pantalla. Devuelve el id del registro creado.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| nombre | string | no | máx. largo 500 |
| tipoServicioId | string | no | máx. largo 64 |
| hitos | lista de string o string | no |  |

### plantillas_de_hitos.editar

Tipo: escritura. Usa la IA del sistema: no.

Cambia un registro de Plantillas de hitos por su id. Se envían todos los campos, como en el formulario de edición de la pantalla. Devuelve el id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| nombre | string | no | máx. largo 500 |
| tipoServicioId | string | no | máx. largo 64 |
| hitos | lista de string o string | no |  |
| id | string | sí | máx. largo 64 |

### plantillas_de_hitos.dar_de_baja

Tipo: destructiva. Usa la IA del sistema: no.

Da de baja un registro de Plantillas de hitos por su id (baja lógica). No se puede si otro registro lo usa. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### plantillas_de_hitos.listar

Tipo: lectura. Usa la IA del sistema: no.

Lista los registros de Plantillas de hitos, con búsqueda, orden, página y los filtros de la pantalla. Devuelve las columnas del listado, el total y las filas con su id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| buscar | string | no | máx. largo 100 |
| orden | string | no | máx. largo 40 |
| direccion | `asc` \| `desc` | no |  |
| pagina | integer o string | no |  |
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| desde | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| hasta | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |

### plantillas_de_hitos.ver

Tipo: lectura. Usa la IA del sistema: no.

Muestra un registro de Plantillas de hitos por su id, con los valores de los campos como los muestra el formulario de edición.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### plantillas_de_recursos.crear

Tipo: escritura. Usa la IA del sistema: no.

Da de alta un registro de Plantillas de recursos. Los campos obligatorios y sus reglas son los del formulario de la pantalla. Devuelve el id del registro creado.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| nombre | string | no | máx. largo 500 |
| tipoServicioId | string | no | máx. largo 64 |
| recursos | lista de string o string | no |  |

### plantillas_de_recursos.editar

Tipo: escritura. Usa la IA del sistema: no.

Cambia un registro de Plantillas de recursos por su id. Se envían todos los campos, como en el formulario de edición de la pantalla. Devuelve el id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| nombre | string | no | máx. largo 500 |
| tipoServicioId | string | no | máx. largo 64 |
| recursos | lista de string o string | no |  |
| id | string | sí | máx. largo 64 |

### plantillas_de_recursos.dar_de_baja

Tipo: destructiva. Usa la IA del sistema: no.

Da de baja un registro de Plantillas de recursos por su id (baja lógica). No se puede si otro registro lo usa. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### plantillas_de_recursos.listar

Tipo: lectura. Usa la IA del sistema: no.

Lista los registros de Plantillas de recursos, con búsqueda, orden, página y los filtros de la pantalla. Devuelve las columnas del listado, el total y las filas con su id.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| buscar | string | no | máx. largo 100 |
| orden | string | no | máx. largo 40 |
| direccion | `asc` \| `desc` | no |  |
| pagina | integer o string | no |  |
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| desde | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| hasta | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |

### plantillas_de_recursos.ver

Tipo: lectura. Usa la IA del sistema: no.

Muestra un registro de Plantillas de recursos por su id, con los valores de los campos como los muestra el formulario de edición.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |

### grupos.agregar_cliente

Tipo: escritura. Usa la IA del sistema: no.

Agrega un cliente a un grupo económico. Si el cliente ya está en otro grupo no lo mueve: devuelve agregado en falso y el nombre del grupo actual; para moverlo, usar grupos.mover_cliente después de confirmar.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| grupoId | string | sí | máx. largo 64 |
| clienteId | string | sí | máx. largo 64 |

### grupos.mover_cliente

Tipo: escritura. Usa la IA del sistema: no.

Mueve un cliente al grupo indicado, aunque ya esté en otro. Usar después de que la persona confirmó el movimiento.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| grupoId | string | sí | máx. largo 64 |
| clienteId | string | sí | máx. largo 64 |

### grupos.sacar_cliente

Tipo: destructiva. Usa la IA del sistema: no.

Saca a un cliente de un grupo económico. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| grupoId | string | sí | máx. largo 64 |
| clienteId | string | sí | máx. largo 64 |

### grupos.ver_clientes

Tipo: lectura. Usa la IA del sistema: no.

Muestra un grupo económico con sus clientes y los clientes que se le pueden agregar (con el grupo que tienen hoy).

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| grupoId | string | sí | máx. largo 64 |

### camiones.editar_inspeccion

Tipo: escritura. Usa la IA del sistema: no.

Corrige la fecha, el resultado (aprobado u observado) y las observaciones de una inspección de un camión, por el id de la inspección.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| fecha | string | no | máx. largo 10 |
| resultado | `aprobado` \| `observado` | no |  |
| observaciones | string | no | máx. largo 500 |
| id | string | sí | máx. largo 64 |

### camiones.cotizar_renovacion

Tipo: escritura. Usa la IA del sistema: no.

Crea un servicio en estado Creado para renovar las inspecciones por vencer o vencidas de un camión (las cuatro si no hay ninguna). Devuelve el id del servicio creado.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| camionId | string | sí | máx. largo 64 |

### camiones.ver_ficha

Tipo: lectura. Usa la IA del sistema: no.

Muestra la ficha de un camión con sus inspecciones y el estado de cada reloj de vencimiento.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| camionId | string | sí | máx. largo 64 |

### egresos.registrar_pago

Tipo: escritura. Usa la IA del sistema: no.

Registra un pago de un egreso: fecha (aaaa-mm-dd), importe en la moneda del egreso, id de la cuenta desde la que se paga y observaciones opcionales. Si la cuenta es de otra moneda, tipoDeCambio (pesos por dólar) y fuenteDelCambio. No puede superar el saldo. Para emitir desde un banco, usá chequeFormato (fisico o echeq), chequeNumero y chequeFechaPago. Para endosar desde una cartera, indicá chequeId y el importe completo en la misma moneda del egreso. Devuelve ok.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| egresoId | string | sí | máx. largo 64 |
| fecha | string | no | máx. largo 10 |
| importe | number o string | no |  |
| cuentaId | string | no | máx. largo 64 |
| tipoDeCambio | string | no | máx. largo 40 |
| fuenteDelCambio | string | no | máx. largo 200 |
| chequeId | string | no | máx. largo 64 |
| chequeFormato | `fisico` \| `echeq` | no |  |
| chequeNumero | string | no | máx. largo 40 |
| chequeFechaPago | string | no | máx. largo 10 |
| observaciones | string | no | máx. largo 5000 |

### egresos.anular_pago

Tipo: destructiva. Usa la IA del sistema: no.

Anula un pago de un egreso por el id del pago: el saldo del egreso vuelve a subir. Pedir confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| pagoId | string | sí | máx. largo 64 |

### egresos.guardar_detalle_fiscal

Tipo: escritura. Usa la IA del sistema: no.

Guarda el detalle fiscal de un egreso: tipo de comprobante, punto de venta, número, período fiscal (aaaa-mm) y el desglose en líneas (concepto, jurisdicción si corresponde e importe). Reemplaza el desglose anterior. Reglas: una línea neto_* y su iva_* por cada alícuota de la factura (21, 10,5, 27, 5 o 2,5 %); lo que no integra el neto gravado va en no_gravado (en combustibles, el ICL y el IDC); exento en exento; cada percepción de IIBB en su línea con su jurisdicción; la suma de las líneas es exactamente el total del egreso y el IVA de cada alícuota tiene que coincidir con su neto. Facturas B, C y tickets: una sola línea no_gravado por el total (o el atajo sin_credito). Ejemplo, factura A de combustible: neto_21 100.000; iva_21 21.000; no_gravado 18.500 (ICL + IDC); percepcion_iibb 3.000 (Catamarca); total 142.500. Con el archivo del comprobante: si el egreso no tenía, se adjunta; si ya tenía, no se reemplaza y vuelve en avisos.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| egresoId | string | sí | máx. largo 64 |
| tipoComprobante | string | no | máx. largo 40 |
| puntoVenta | number o string | no |  |
| numeroComprobanteFiscal | number o string | no |  |
| periodoFiscal | string | no | máx. largo 7 |
| lineas | lista de object | no | máx. elementos 100 |

### egresos.guardar_datos_del_exterior

Tipo: escritura. Usa la IA del sistema: no.

Guarda los datos de una factura del exterior (egreso de tipo factura_exterior): país del prestador (clave de la lista de ARCA u otro), CUIT país, NIF y el IVA de la importación en pesos: forma (vep o percibido), fecha de ingreso (aaaa-mm-dd), importe, CUIT de la entidad de pago, número de VEP o liquidación y crédito computable (por defecto, el importe). Sin forma de IVA, no hay crédito fiscal. Reemplaza lo anterior.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| egresoId | string | sí | máx. largo 64 |
| pais | string | no | máx. largo 40 |
| cuitPais | string | no | máx. largo 20 |
| nif | string | no | máx. largo 40 |
| ivaForma | string | no | máx. largo 20 |
| ivaFecha | string | no | máx. largo 10 |
| ivaImporte | number o string | no |  |
| ivaCuitEntidad | string | no | máx. largo 20 |
| ivaReferencia | string | no | máx. largo 80 |
| credito | number o string | no |  |

### egresos.aplicar_atajo_fiscal

Tipo: escritura. Usa la IA del sistema: no.

Completa el desglose fiscal de un egreso desde su total con un atajo (factura A al 21 %, factura A al 10,5 % o sin crédito fiscal). Reemplaza el desglose que había.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| egresoId | string | sí | máx. largo 64 |
| atajo | `factura_a_21` \| `factura_a_105` \| `sin_credito` | sí |  |

### egresos.listar

Tipo: lectura. Usa la IA del sistema: no.

Lista los egresos del período con búsqueda, orden y página, como la pantalla de Egresos. Cada fila trae si tiene saldo por pagar, si le falta el detalle fiscal, si le falta el archivo del comprobante (sinComprobante: factura, tique, nota o liquidación A sin documento) y el gasto recurrente que lo generó. Con sinComprobante: true, solo los que no tienen el archivo. Genera antes los egresos de los gastos recurrentes que ya tocan.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| buscar | string | no | máx. largo 100 |
| orden | string | no | máx. largo 40 |
| direccion | `asc` \| `desc` | no |  |
| pagina | integer o string | no |  |
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| desde | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| hasta | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| proveedorId | string | no | máx. largo 64 |
| centroCostoId | string | no | máx. largo 64 |
| sinComprobante | boolean | no |  |

### egresos.ver_pagos

Tipo: lectura. Usa la IA del sistema: no.

Muestra un egreso con su saldo, sus pagos y las cuentas desde las que se puede pagar.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| egresoId | string | sí | máx. largo 64 |

### egresos.ver_detalle_fiscal

Tipo: lectura. Usa la IA del sistema: no.

Muestra el detalle fiscal de un egreso: comprobante, período, líneas del desglose, crédito fiscal y avisos.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| egresoId | string | sí | máx. largo 64 |

### egresos.por_pagar

Tipo: lectura. Usa la IA del sistema: no.

Lista los egresos con saldo por pagar, por vencimiento, con lo vencido arriba y los saldos por moneda. Admite incluir los ya pagados, filtrar por proveedor o solo vencidos.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| pagados | `si` \| `` | no |  |
| vencidos | `1` \| `` | no |  |
| proveedor | string | no | máx. largo 64 |
| orden | string | no | máx. largo 40 |
| direccion | `asc` \| `desc` | no |  |
| pagina | integer o string | no |  |

### egresos.pagado

Tipo: lectura. Usa la IA del sistema: no.

Lista los pagos hechos en el período (mes, o desde y hasta en aaaa-mm), en una moneda, con su total.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| desde | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| hasta | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| moneda | string | no | máx. largo 10 |

### bancos.ver_saldos

Tipo: lectura. Usa la IA del sistema: no.

Devuelve el saldo de hoy de las cuentas indicadas. Si no hay saldo inicial a esa fecha, el saldo es nulo.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| cuentas | lista de string | sí | máx. elementos 250 |

### bancos.ver_libro

Tipo: lectura. Usa la IA del sistema: no.

Muestra el libro de una cuenta con entradas, salidas y saldo corrido para el período elegido.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| cuentaId | string | sí | formato uuid |
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| desde | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| hasta | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |

### bancos.ver_conciliacion

Tipo: lectura. Usa la IA del sistema: no.

Muestra líneas del extracto, registros sin conciliar, propuestas y grupos de una cuenta.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| cuentaId | string | sí | formato uuid |

### bancos.ver_cash_flow

Tipo: lectura. Usa la IA del sistema: no.

Muestra saldos y flujos del período por cuenta y moneda, con detalle por cliente, centro de costo y clase de movimiento.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| desde | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| hasta | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |

### bancos.fijar_saldo_inicial

Tipo: escritura. Usa la IA del sistema: no.

Fija el saldo del libro de una cuenta al cierre de una fecha. Solo para administradores. El importe es texto con coma decimal y puede ser negativo.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| cuentaId | string | sí | formato uuid |
| fecha | string | sí |  |
| importe | string | sí | máx. largo 32 |

### bancos.registrar_movimiento

Tipo: escritura. Usa la IA del sistema: no.

Registra una transferencia, aporte, retiro, interés o ajuste en una cuenta. Las transferencias llevan la otra cuenta y su fecha y, entre monedas distintas, su importe. Los ajustes requieren motivo y administrador. Con una línea pendiente indicada, concilia también el movimiento.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| cuentaId | string | sí | formato uuid |
| clase | `transferencia` \| `aporte_socio` \| `retiro_socio` \| `interes` \| `ajuste` | sí |  |
| fecha | string | sí |  |
| importe | string | sí | máx. largo 32 |
| sentido | `entrada` \| `salida` | no |  |
| motivo | string | no | máx. largo 500 |
| otraCuentaId | string | no | formato uuid |
| fechaOtra | string | no |  |
| importeOtro | string | no | máx. largo 32 |
| lineaId | string | no | formato uuid |

### bancos.anular_movimiento

Tipo: destructiva. Usa la IA del sistema: no.

Anula un movimiento de la cuenta y deshace sus conciliaciones. Pedí confirmación antes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| cuentaId | string | sí | formato uuid |
| id | string | sí | formato uuid |

### bancos.previsualizar_extracto

Tipo: lectura. Usa la IA del sistema: no.

Devuelve el mapeo de columnas y una vista previa de diez filas de un extracto CSV o XLSX de la cuenta.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| cuentaId | string | sí | formato uuid |
| mapeo | object | no |  |

### bancos.importar_extracto

Tipo: escritura. Usa la IA del sistema: no.

Importa un extracto CSV o XLSX con el mapeo elegido. Marca las posibles repetidas para revisión. Indicá si el extracto cubre todo su período.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| cuentaId | string | sí | formato uuid |
| mapeo | object | sí |  |
| completo | boolean | sí |  |

### bancos.conciliar_grupo

Tipo: escritura. Usa la IA del sistema: no.

Concilia las líneas y los registros seleccionados de una cuenta si ambas sumas coinciden exactamente.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| cuentaId | string | sí | formato uuid |
| lineas | lista de string | sí | máx. elementos 100 |
| registros | lista de string | sí | máx. elementos 100 |

### bancos.anular_entre_si

Tipo: escritura. Usa la IA del sistema: no.

Concilia entre sí dos o más líneas pendientes de una cuenta bancaria que suman cero.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| cuentaId | string | sí | formato uuid |
| idsLineas | lista de string | sí | máx. elementos 500 |

### bancos.conciliar_propuestas

Tipo: escritura. Usa la IA del sistema: no.

Confirma en conjunto las propuestas automáticas seleccionadas. Si alguna dejó de ser única, volvés a revisar todas.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| cuentaId | string | sí | formato uuid |
| propuestas | lista de object | sí | máx. elementos 500 |

### bancos.desconciliar_grupo

Tipo: destructiva. Usa la IA del sistema: no.

Deshace una conciliación y devuelve sus líneas a pendiente sin tocar la plata.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| cuentaId | string | sí | formato uuid |
| id | string | sí | formato uuid |

### bancos.resolver_linea

Tipo: escritura. Usa la IA del sistema: no.

Confirma que una posible repetida es otra línea, la descarta, o ignora una línea pendiente con motivo.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| cuentaId | string | sí | formato uuid |
| id | string | sí | formato uuid |
| decision | `otra` \| `descartar` \| `ignorar` | sí |  |
| motivo | string | no | máx. largo 250 |

### bancos.preparar_gasto

Tipo: lectura. Usa la IA del sistema: no.

Devuelve los campos del alta de egreso que corresponden a un débito pendiente del extracto.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| cuentaId | string | sí | formato uuid |
| lineaId | string | sí | formato uuid |

### bancos.crear_gasto

Tipo: escritura. Usa la IA del sistema: no.

Da de alta un egreso con el formulario habitual, registra el pago de la línea de débito en su cuenta y los concilia en un único paso.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| fecha | string | no | máx. largo 10 |
| concepto | string | no | máx. largo 500 |
| centroCostoId | string | no | máx. largo 64 |
| servicioId | string | no | máx. largo 64 |
| proveedorId | string | no | máx. largo 64 |
| tipoComprobante | `factura_a` \| `factura_b` \| `factura_c` \| `nc_a` \| `nc_b` \| `nc_c` \| `nd_a` \| `nd_b` \| `nd_c` \| `ticket` \| `tique_factura_a` \| `liquidacion_a` \| `resumen_bancario` \| `recibo` \| `liquidacion` \| `factura_exterior` \| `sin_comprobante` | no |  |
| puntoVenta | number o string | no |  |
| numeroComprobanteFiscal | number o string | no |  |
| numeroComprobante | string | no | máx. largo 500 |
| periodoFiscal | string | no | máx. largo 500 |
| importe | string | no | máx. largo 32 |
| importeMoneda | string | no | máx. largo 10 |
| cambio | number o string | no |  |
| cambioFuente | string | no | máx. largo 200 |
| vencimiento | string | no | máx. largo 10 |
| observaciones | string | no | máx. largo 5000 |
| cuentaId | string | sí | formato uuid |
| lineaId | string | sí | formato uuid |

### cheques.listar

Tipo: lectura. Usa la IA del sistema: no.

Lista cheques recibidos o emitidos con su estado y totales por moneda. Permite filtrar por estados y por fecha de pago.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| direccion | `recibido` \| `emitido` | sí |  |
| estados | lista de `en_cartera` \| `depositado` \| `acreditado` \| `endosado` \| `rechazado` \| `a_debitar` \| `debitado` \| `anulado` | no |  |
| desde | string | no |  |
| hasta | string | no |  |

### cheques.depositar

Tipo: escritura. Usa la IA del sistema: no.

Deposita cheques en cartera en una cuenta bancaria de la misma moneda. Indicá fecha de depósito y, opcionalmente, de acreditación.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| ids | lista de string | sí | máx. elementos 500 |
| cuentaBancoId | string | sí | formato uuid |
| fecha | string | sí |  |
| fechaAcreditacion | string | no |  |

### cheques.marcar_rechazado

Tipo: escritura. Usa la IA del sistema: no.

Marca rechazado un cheque recibido en cartera o depositado. Anula el depósito vigente y el cobro. Requiere fecha y motivo.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | formato uuid |
| fecha | string | sí |  |
| motivo | string | sí | mín. largo 1, máx. largo 500 |

### bancos.ver_gastos_bancarios_del_mes

Tipo: lectura. Usa la IA del sistema: no.

Propone el resumen y los impuestos bancarios a partir de los débitos pendientes del mes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| cuentaId | string | sí | formato uuid |
| mes | string | sí |  |

### bancos.crear_gastos_bancarios_del_mes

Tipo: escritura. Usa la IA del sistema: no.

Crea los egresos de gastos bancarios del mes, los paga por día y concilia los débitos correspondientes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| cuentaId | string | sí | formato uuid |
| mes | string | sí |  |
| centroCostoId | string | sí | formato uuid |
| proveedorId | string | no | formato uuid |

### impuestos.subir_cruce_arca

Tipo: escritura. Usa la IA del sistema: no.

Sube el Excel de Mis Comprobantes Recibidos y guarda un cruce para el mes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| mes | string | sí | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |

### impuestos.ver_cruce_arca

Tipo: lectura. Usa la IA del sistema: no.

Devuelve el último cruce con ARCA del mes actualizado con los egresos vigentes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| mes | string | sí | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |

### impuestos.cargar_desde_arca

Tipo: escritura. Usa la IA del sistema: no.

Registra y paga en una cuenta en pesos los comprobantes seleccionados que están solo en ARCA.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| cruceId | string | sí | formato uuid |
| lineas | lista de string | sí | máx. elementos 500 |
| cuentaId | string | sí | formato uuid |

### impuestos.marcar_no_corresponde

Tipo: escritura. Usa la IA del sistema: no.

Marca un comprobante de ARCA como No corresponde para cruces actuales y futuros.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| lineaId | string | sí | formato uuid |

### impuestos.confirmar_posible_coincidencia

Tipo: escritura. Usa la IA del sistema: no.

Copia los datos fiscales de ARCA a un egreso candidato sin número fiscal.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| lineaId | string | sí | formato uuid |
| egresoId | string | sí | formato uuid |

### proyeccion.ver

Tipo: lectura. Usa la IA del sistema: no.

Muestra la proyección de caja para las próximas 13 semanas en ARS (por defecto) o USD. Incluye saldo de hoy, entradas, salidas, neto, saldo al cierre y el detalle con sus avisos. Los importes se expresan en centavos de la moneda elegida.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| moneda | `ARS` \| `USD` | no |  |

### impuestos.guardar_obligacion

Tipo: escritura. Usa la IA del sistema: no.

Crea o edita una obligación fiscal (por id). Recibe nombre, tipo, periodicidad, día por defecto, mes anual y estado activo. Un día vacío deja la obligación sin vencimientos automáticos.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | no | formato uuid |
| nombre | string | sí | mín. largo 1, máx. largo 120 |
| tipo | `iva` \| `iibb` \| `f931` \| `ganancias_anticipo` \| `ganancias_ddjj` \| `autonomos` \| `otra` | sí |  |
| periodicidad | `mensual` \| `anual` | sí |  |
| dia | string o integer | no |  |
| mesAnual | string o integer | no |  |
| activa | `si` \| `no` | sí |  |

### impuestos.generar_vencimientos

Tipo: escritura. Usa la IA del sistema: no.

Genera los vencimientos fiscales de un año por sus períodos, sin duplicar ni modificar los que ya existen.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| anio | integer | sí | mín. 1900, máx. 9998 |

### impuestos.listar_vencimientos

Tipo: lectura. Usa la IA del sistema: no.

Lista los vencimientos fiscales del año, con los estados de presentación y pago.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| anio | integer | sí | mín. 1900, máx. 9998 |

### impuestos.editar_vencimiento

Tipo: escritura. Usa la IA del sistema: no.

Corrige la fecha de vencimiento y la moneda e importe opcional a pagar de una obligación fiscal.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | formato uuid |
| fecha | string | sí | formato date |
| importe | string | no | máx. largo 30 |
| moneda | `ARS` \| `USD` | no |  |

### impuestos.presentar_vencimiento

Tipo: escritura. Usa la IA del sistema: no.

Marca el vencimiento fiscal como presentado en la fecha indicada y adjunta, si se provee, el acuse.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | formato uuid |
| fecha | string | sí | formato date |

### impuestos.pagar_vencimiento

Tipo: escritura. Usa la IA del sistema: no.

Marca un vencimiento fiscal como pagado sin crear un egreso.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | formato uuid |

### impuestos.crear_egreso

Tipo: escritura. Usa la IA del sistema: no.

Da de alta un egreso y lo vincula al vencimiento fiscal indicado, que queda pagado. Recibe los mismos campos que el alta de egresos y el id del vencimiento.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| fecha | string | no | máx. largo 10 |
| concepto | string | no | máx. largo 500 |
| centroCostoId | string | no | máx. largo 64 |
| servicioId | string | no | máx. largo 64 |
| proveedorId | string | no | máx. largo 64 |
| tipoComprobante | `factura_a` \| `factura_b` \| `factura_c` \| `nc_a` \| `nc_b` \| `nc_c` \| `nd_a` \| `nd_b` \| `nd_c` \| `ticket` \| `tique_factura_a` \| `liquidacion_a` \| `resumen_bancario` \| `recibo` \| `liquidacion` \| `factura_exterior` \| `sin_comprobante` | no |  |
| puntoVenta | number o string | no |  |
| numeroComprobanteFiscal | number o string | no |  |
| numeroComprobante | string | no | máx. largo 500 |
| periodoFiscal | string | no | máx. largo 500 |
| importe | number o string | no |  |
| importeMoneda | string | no | máx. largo 10 |
| cambio | number o string | no |  |
| cambioFuente | string | no | máx. largo 200 |
| vencimiento | string | no | máx. largo 10 |
| observaciones | string | no | máx. largo 5000 |
| vencimientoId | string | sí | formato uuid |

### impuestos.revisar_cierre

Tipo: lectura. Usa la IA del sistema: no.

Lista lo que falta para cerrar un mes y avisa si el paquete va a incluir solo enlaces a comprobantes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| mes | string | sí | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |

### impuestos.cerrar_mes

Tipo: escritura. Usa la IA del sistema: no.

Guarda un nuevo ZIP contable y registra el cierre del mes sin congelar datos. Si hay faltantes, requiere aceptarFaltantes.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| mes | string | sí | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| aceptarFaltantes | boolean | no |  |

### sueldos.liquidar_mes

Tipo: escritura. Usa la IA del sistema: no.

Arma el borrador de la liquidación de un mes (aaaa-mm), mensual o SAC, copiando personas y netos de la última registrada del mismo tipo. Solo para administradores.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| periodo | string | sí | máx. largo 10 |
| tipo | `mensual` \| `sac` | sí |  |

### sueldos.registrar_liquidacion

Tipo: escritura. Usa la IA del sistema: no.

Registra una liquidación en borrador: crea los egresos agregados de sueldos y de cargas sociales, sin nombres. Solo para administradores.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| liquidacionId | string | sí | máx. largo 64 |

### sueldos.volver_a_borrador

Tipo: escritura. Usa la IA del sistema: no.

Vuelve a borrador una liquidación registrada y da de baja sus egresos. No se puede si alguno ya tiene pagos. Solo para administradores.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| liquidacionId | string | sí | máx. largo 64 |

### sueldos.guardar_cargas_del_mes

Tipo: escritura. Usa la IA del sistema: no.

Guarda en una liquidación en borrador las cargas del mes (importe en pesos), su vencimiento y la fecha de pago de los sueldos (aaaa-mm-dd). Solo para administradores.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| liquidacionId | string | sí | máx. largo 64 |
| cargas | string | sí | máx. largo 30 |
| vencimientoCargas | string | sí | máx. largo 10 |
| fechaPago | string | sí | máx. largo 10 |

### sueldos.guardar_neto_de_persona

Tipo: escritura. Usa la IA del sistema: no.

Guarda el neto de una persona en una liquidación en borrador (importe en pesos); vacío lo quita. Solo para administradores.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| liquidacionId | string | sí | máx. largo 64 |
| personalId | string | sí | máx. largo 64 |
| neto | string | sí | máx. largo 30 |

### sueldos.ver_mes

Tipo: lectura. Usa la IA del sistema: no.

Muestra la liquidación de un mes (aaaa-mm; por defecto el actual), mensual o SAC: estado, neto de cada persona, total, cargas y fechas. Devuelve null si no hay liquidación. Solo para administradores.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| tipo | `mensual` \| `sac` | no |  |

### configuracion.guardar_avisos_por_mail

Tipo: escritura. Usa la IA del sistema: no.

Prende o apaga el interruptor general de los avisos por mail (el resumen diario de las 8:00). Está apagado por defecto. Solo para administradores.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| activo | boolean | sí |  |

### configuracion.mandar_mail_de_prueba

Tipo: escritura. Usa la IA del sistema: no.

Manda un mail de prueba al administrador que lo pide, para comprobar que los avisos por mail funcionan. Queda en el registro de envíos. Solo para administradores.

Sin campos de entrada.

### configuracion.guardar_resumen_por_mail

Tipo: escritura. Usa la IA del sistema: no.

Activa o desactiva, para la persona que llama, la casilla «Recibir el resumen diario por mail». Cada persona cambia solo la suya.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| recibir | boolean | sí |  |

### configuracion.guardar_impuestos

Tipo: escritura. Usa la IA del sistema: no.

Guarda la configuración de Impuestos: régimen (local o convenio multilateral), jurisdicción local, coeficiente (entre 0 y 1) y alícuota (en %) de cada jurisdicción, y el saldo a favor inicial de IVA con el mes desde el que rige (aaaa-mm). Reemplaza la configuración anterior. Solo para administradores.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| regimen | `local` \| `convenio_multilateral` | sí |  |
| jurisdiccionLocal | string | no | máx. largo 40 |
| jurisdicciones | lista de object | sí | máx. elementos 50 |
| saldoInicialIva | number o string | no |  |
| saldoDesde | string | no | máx. largo 7 |

### configuracion.guardar_ia

Tipo: escritura. Usa la IA del sistema: sí.

Guarda el modelo de IA de las lecturas, el del asistente, el tope de gasto y el CUIT de la configuración de IA del sistema. Solo para administradores. Es configuración de la IA del sistema: no se publica por MCP.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| modelo | string | sí | máx. largo 200 |
| modeloAsistente | string | sí | máx. largo 200 |
| tope | string | sí | máx. largo 50 |
| cuit | string | sí | máx. largo 50 |

### configuracion.ver_impuestos

Tipo: lectura. Usa la IA del sistema: no.

Muestra la configuración de Impuestos: régimen, jurisdicciones con su coeficiente y alícuota, y el saldo inicial de IVA. Solo para administradores.

Sin campos de entrada.

### impuestos.ver

Tipo: lectura. Usa la IA del sistema: no.

Muestra lo de Impuestos de un mes (aaaa-mm; por defecto el mes anterior): libros de IVA de ventas y compras, posición de IVA, Ingresos Brutos, retenciones sufridas y lo que falta revisar, en pesos. Solo para administradores.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |

### reportes.enviar

Tipo: escritura. Usa la IA del sistema: no.

Manda un reporte sobre el sistema: tipo (problema, sugerencia o duda), el texto, la urgencia si es un problema, la pantalla desde la que se manda y su contexto. Puede llevar una captura de imagen. Lo puede mandar cualquier persona con sesión.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| tipo | string | sí | máx. largo 20 |
| texto | string | sí | máx. largo 20000 |
| urgencia | string o null | no |  |
| ruta | string | sí | máx. largo 500 |
| tituloPantalla | string | sí | máx. largo 200 |
| contexto | cualquiera | no |  |

### reportes.responder

Tipo: escritura. Usa la IA del sistema: no.

Cambia el estado (nuevo, visto, en_curso, resuelto o descartado) y la respuesta de un reporte, por su id. Solo para administradores.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| id | string | sí | máx. largo 64 |
| estado | string | sí | máx. largo 20 |
| respuesta | string | no | máx. largo 20000 |

### reportes.listar

Tipo: lectura. Usa la IA del sistema: no.

Lista los reportes de todas las personas, los más nuevos primero. Sin estado, solo los pendientes (nuevo y visto); con estado todos, sin filtrar. Admite filtrar por tipo y por persona. Solo para administradores. No marca nada como visto.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| estado | `nuevo` \| `visto` \| `en_curso` \| `resuelto` \| `descartado` \| `todos` | no |  |
| tipo | `problema` \| `sugerencia` \| `duda` | no |  |
| usuarioId | string | no | máx. largo 64 |

### reportes.listar_mios

Tipo: lectura. Usa la IA del sistema: no.

Lista los reportes que mandó la persona que consulta, con su estado y la respuesta si la hay.

Sin campos de entrada.

### documentos.listar

Tipo: lectura. Usa la IA del sistema: no.

Lista los documentos subidos al sistema en un período (mes, o desde y hasta en aaaa-mm), con búsqueda por nombre y filtros por procedencia, cliente y servicio. Cada uno trae su procedencia (cotización, orden de compra, factura, cobro, egreso, alcance, cierre de mes o acuse fiscal), servicio, cliente y quién lo subió. Son 30 por página.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| buscar | string | no | máx. largo 100 |
| procedencia | `cotizacion` \| `orden` \| `factura` \| `cobro` \| `egreso` \| `alcance` \| `cierre` \| `acuse` | no |  |
| cliente | string | no | máx. largo 64 |
| servicio | string | no | máx. largo 64 |
| pagina | integer o string | no |  |
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| desde | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| hasta | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |

### inicio.resumen

Tipo: lectura. Usa la IA del sistema: no.

Muestra lo que hay en el Inicio: el tablero del mes (plata pendiente y números del período), los avisos del calendario de la persona y el embudo de servicios por etapa con los que están quietos. Genera antes los egresos de los gastos recurrentes que ya tocan.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| mes | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| desde | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| hasta | string | no | patrón ^\d{4}-(0[1-9]\|1[0-2])$ |
| moneda | string | no | máx. largo 10 |

### documentos.pedir_subida

Tipo: escritura. Usa la IA del sistema: no.

Pide un enlace de un solo uso (vence a los 15 minutos) para subir un archivo de hasta 100 MB (PDF, Word, Excel, JPG o PNG); el archivo no viaja dentro del mensaje. Con acceso a archivos locales, mandarlo con un PUT con el archivo como cuerpo a `url`. Sin ese acceso (Claude.ai, ChatGPT), mostrarle `urlParaPersonas` a la persona para que elija el archivo en esa página. Después se consulta con documentos.estado_de_subida hasta que figure «recibida». Para el comprobante de un egreso, pedila antes de crearlo y pasá el subidaId en egresos.crear.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| nombre | string | sí | máx. largo 200 |
| tamano | integer | sí | mín. 1, máx. 104857600 |

### documentos.estado_de_subida

Tipo: lectura. Usa la IA del sistema: no.

Dice en qué estado está una subida pedida con documentos.pedir_subida (pendiente, recibida, usada o vencida), con el nombre y el tamaño. Solo de las propias.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| subidaId | string | sí | formato uuid |

### datos.describir

Tipo: lectura. Usa la IA del sistema: no.

Devuelve el diccionario de datos en castellano: las entidades que se pueden consultar con sus campos (tipo, significado, filtros y orden permitidos), las medidas y dimensiones de datos.resumir con su definición exacta, y los operadores válidos. Pedilo primero, antes de consultar o resumir. Solo muestra lo que el rol de quien llama ve en pantalla.

Sin campos de entrada.

### datos.resumir

Tipo: lectura. Usa la IA del sistema: no.

Calcula una medida de plata o de servicios (facturado, cobrado, por_cobrar, egresos, pagado, por_pagar, margen o cantidad_de_servicios) entre dos fechas, agrupada por hasta dos dimensiones y con filtros opcionales. Las cuentas las hace el sistema con las reglas de las pantallas: no las rehagas. Las monedas no se mezclan. Devuelve las filas, los totales por moneda y generadoEl, la fecha y hora para mostrar «datos al ...» en el tablero. Pedí datos.describir antes para ver las definiciones.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| medida | `facturado` \| `cobrado` \| `por_cobrar` \| `egresos` \| `pagado` \| `por_pagar` \| `margen` \| `cantidad_de_servicios` | sí |  |
| agrupar_por | lista de `cliente` \| `grupo` \| `tipo_de_servicio` \| `responsable` \| `etapa` \| `mes` \| `moneda` | no | máx. elementos 2 |
| desde | string | sí | patrón ^\d{4}-\d{2}-\d{2}$ |
| hasta | string | sí | patrón ^\d{4}-\d{2}-\d{2}$ |
| moneda | `ARS` \| `USD` | no |  |
| filtros | object | no |  |

### datos.consultar

Tipo: lectura. Usa la IA del sistema: no.

Trae el detalle fila por fila de una entidad (servicios, cotizaciones, ordenes_de_compra, facturas, cobros, ajustes, egresos, pagos, vencimientos, clientes, proveedores o camiones), con los campos, filtros y orden que pidas, paginado (hasta 500 por página). Solo acepta campos y operadores del diccionario (datos.describir). No trae lo dado de baja. Para totales de plata usá datos.resumir.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| entidad | `servicios` \| `cotizaciones` \| `ordenes_de_compra` \| `facturas` \| `cobros` \| `ajustes` \| `egresos` \| `pagos` \| `vencimientos` \| `clientes` \| `proveedores` \| `camiones` | sí |  |
| campos | lista de string | no | máx. elementos 60 |
| filtros | lista de object | no | máx. elementos 20 |
| orden | object | no |  |
| pagina | integer | no | mín. 1, máx. 100000 |
| porPagina | integer | no | mín. 1, máx. 500 |

### datos.exportar

Tipo: escritura. Usa la IA del sistema: no.

Genera un archivo CSV (UTF-8, separado por punto y coma, para Excel) con el detalle de una entidad (consulta, sin paginar, hasta 50.000 filas) o con un resumen (resumen), y devuelve un enlace de descarga de un solo uso que vence a los 15 minutos. Pasá exactamente una de las dos: consulta o resumen. Queda registrado en la auditoría. Hoy solo existe el formato csv.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| formato | `csv` | sí |  |
| consulta | object | no |  |
| resumen | object | no |  |
