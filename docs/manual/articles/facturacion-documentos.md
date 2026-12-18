## Revisar facturas, XML y correo

Abre **Facturación → Documentos electrónicos** con `Billing.Sri.View`.
Generar o reintentar requiere los permisos y condiciones del documento;
leer esta guía no los concede.

1. Filtra por fechas y estado y localiza la orden y el número de factura.
2. Expande el detalle y revisa fecha de emisión, ambiente, clave de acceso,
   estado, reintentos y mensaje completo del error.
3. Usa **Descargar XML** o **Ver respuesta del SRI** para investigar el rechazo.
4. Si está autorizada, verifica número y fecha de autorización y descarga el
   **RIDE (PDF)** cuando esté disponible.
5. Revisa por separado destinatario y estado del correo. **Enviar factura por
   correo** no es lo mismo que enviarla al SRI.

## Registrar una factura ya anulada en el SRI

Esta opcion es exclusiva de usuarios con rol **Administrador** activo. No anula
el comprobante en el portal del SRI: registra una anulacion ya confirmada alli.

1. Localiza la factura equivocada en **Documentos electronicos**, no la factura
   correcta que emitiste como reemplazo.
2. En sus acciones, abre **Registrar anulacion realizada en el SRI**.
3. Revisa la caja original, el cobro y sus medios de pago, y los consumos a
   restituir. La caja debe continuar abierta, aunque pertenezca a otro cajero.
4. Ingresa el motivo y la referencia de la confirmacion recibida del SRI.
5. Confirma que la factura ya esta anulada en el SRI y que ese cobro no se recibio.
6. Guarda. El comprobante queda **Anulado**, se revierte el cobro de caja y ventas,
   y se registran devoluciones de los consumos originales al inventario.

Se conservan XML, RIDE original, evidencia del correo y auditoria de la anulacion.
El pedido equivocado queda cancelado para no volver a cobrarlo. La factura y el
pedido de reemplazo no cambian. No se envia otro correo ni se realiza un reembolso.

La primera version requiere un pedido totalmente cobrado con un unico cobro
(que puede contener varios medios de pago). Se bloquean cajas cerradas, pagos
parciales, consumos antiguos sin trazabilidad suficiente y cobros con propinas,
nomina o fidelizacion asociada. Esos casos necesitan revision; no se deben
resolver repitiendo el cobro o modificando movimientos directamente.

## Si el cliente fue corregido

Comprueba que el XML enviado tenga la identificación y el tipo correctos.
No basta con ver el dato actualizado en Clientes. El reintento sigue las reglas
de regeneración y de estado del ERP; una autorización o rechazo de una versión
anterior no demuestra el resultado de una versión corregida.

Si aparece un resultado pendiente o un rechazo anterior, conserva la respuesta
y consulta nuevamente conforme al mensaje. Si se informa un límite diario de
intentos, no sigas pulsando reintentar ni cambies secuenciales o claves para
sortearlo: solicita revisión y respeta la indicación recibida.

## Límites

Un cobro, una autorización fiscal y un envío de correo son hechos distintos.
No cobres nuevamente por un error del SRI o del correo. No alteres una factura
autorizada usando la [corrección interna de medios](/ayuda/ventas-corregir-pagos).

Esta guía describe pantallas y estados del ERP, no determina plazos legales ni
procedimientos de anulación fiscal. Los casos fiscales se revisan con la persona
responsable de contabilidad. Consulta [Configuración fiscal](/ayuda/facturacion-configurar).
