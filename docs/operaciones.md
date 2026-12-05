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
| esCliente | boolean o `on` \| `true` \| `false` \| `` | no |  |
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

Carga una cotización de un servicio con su documento (obligatorio, va como archivo adjunto): fecha, importe con su moneda y vigencia en días. Desde la segunda versión pide el motivo de la revisión. Devuelve su id y su versión.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| servicioId | string | sí | máx. largo 64 |
| fecha | string | no | máx. largo 10 |
| importe | number o string | no |  |
| importeMoneda | string | no | máx. largo 10 |
| vigenciaDias | number o string | no |  |
| motivo | string | no | máx. largo 5000 |
| observaciones | string | no | máx. largo 5000 |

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
| cambioFuente | string | no | máx. largo 40 |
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
| cambioFuente | string | no | máx. largo 40 |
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
| cambioFuente | string | no | máx. largo 40 |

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
| cambioFuente | string | no | máx. largo 40 |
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
| cambioFuente | string | no | máx. largo 40 |
| alicuota | string | no | máx. largo 10 |
| ordenCompraId | string | no | máx. largo 64 |

### servicios.cambiar_tipo_de_cambio_de_factura

Tipo: escritura. Usa la IA del sistema: no.

Completa o cambia el tipo de cambio (pesos por dólar) de una factura ya cargada, con su fuente. Obligatorio si es en dólares; no va si es en pesos.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| facturaId | string | sí | máx. largo 64 |
| cambio | number o string | no |  |
| cambioFuente | string | no | máx. largo 40 |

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
| cambioFuente | string | no | máx. largo 40 |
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

Registra el cobro de una factura: fecha, importe en la moneda de la factura, cuenta donde entra, tipo de cambio si la cuenta es de otra moneda, número de orden de pago y observaciones. Las retenciones van en la lista retenciones (tipo, jurisdicción, importe, certificado). El documento de la orden de pago es opcional y va como adjunto.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| facturaId | string | sí | máx. largo 64 |
| fecha | string | no | máx. largo 10 |
| importe | string | no | máx. largo 40 |
| cuentaId | string | no | máx. largo 64 |
| tipoDeCambio | string | no | máx. largo 40 |
| fuenteDelCambio | string | no | máx. largo 80 |
| ordenPagoNumero | string | no | máx. largo 80 |
| observaciones | string | no | máx. largo 5000 |
| retencion | string | no | máx. largo 40 |
| retenciones | lista de object | no | máx. elementos 50 |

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
| servicioId | string | sí | máx. largo 64 |

### servicios.editar_hito

Tipo: escritura. Usa la IA del sistema: no.

Cambia el texto de un hito que todavía no está realizado. Pide el id del hito.

| Campo | Tipo | Obligatorio | Restricciones |
|---|---|---|---|
| texto | string | no | máx. largo 500 |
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
