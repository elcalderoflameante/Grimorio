## Antes de contar

Necesitas el permiso **Realizar conteos del personal con PIN**, conexión al servidor y un área activa asignada. Cuenta físicamente el artículo de la **bodega indicada**. Si siguen ocurriendo ventas, producción o movimientos, avisa a administración para interpretar correctamente las diferencias.

El personal no ve el saldo esperado del sistema. Es un conteo físico, no una copia del stock registrado.

## Abrir el área

1. Ingresa en **Grimorio Inventario** con sucursal, nombre y PIN.
2. En **Mis áreas**, pulsa **Comenzar conteo**.
3. Si ya existe un borrador compartido, pulsa **Continuar conteo**. Puede haberlo iniciado otra persona autorizada.
4. Comprueba la fecha mostrada y el progreso de artículos contados.

Hay un borrador activo por área. No se crea un documento independiente para cada empleado de la misma área.

## Registrar cada cantidad

1. Usa **Buscar artículo o bodega** para localizar el producto.
2. Escribe directamente en **Cantidad**, dentro de la fila del artículo. Comprueba la bodega y la unidad que aparecen en esa fila; no se abre una ventana.
3. Se admiten cero y cantidades positivas con hasta cuatro decimales, con coma o punto decimal.
4. Pasa al siguiente artículo o pulsa **Siguiente/Hecho** en el teclado para guardar. También puedes usar el botón **Guardar cantidad** de la fila. Espera el estado **Guardado**; el progreso muestra cantidades confirmadas en el servidor.
5. Si necesitas una novedad, pulsa **Observación**. El campo se despliega en la misma fila y se guarda junto con la cantidad.

| Unidad base del artículo | Lo encontrado físicamente | Cantidad a registrar |
| --- | --- | --- |
| kg | 200 gramos de lechuga | 0,2 |
| g | 200 gramos de lechuga | 200 |
| un | 12 bebidas | 12 |
| un | Ninguna bebida | 0 |

> **Vacío no equivale a cero.** Un artículo sin cantidad sigue pendiente. La app no convierte automáticamente cajas, botellas, porciones o kilos.

Puedes corregir una cantidad mientras el documento siga en borrador. Cada cantidad guardada conserva la hora del servidor y el saldo del sistema en ese momento. Cambiar la cantidad toma una nueva comparación; cambiar solo la observación conserva la anterior.

## Continuar después o compartir el área

Las cantidades confirmadas se guardan en el servidor. Puedes salir y continuar el borrador. Otra persona asignada puede continuarlo con su propio PIN; cada línea conserva su autor y el documento identifica al responsable del envío.

Pulsa **Actualizar conteo** para recuperar cambios de otra persona; primero se intentan guardar tus cambios. Si otra persona actualizó un artículo, anota tu cantidad si necesitas conservarla, pulsa **Descartar y recargar** en esa fila y comprueba el valor del servidor antes de repetirla.

Si falla la conexión, la cantidad permanece en la fila con un aviso y **Reintentar guardado**. Buscar o desplazarse por la lista no descarta lo escrito. Al volver atrás se intentan guardar los cambios; si no es posible, la app permite seguir contando o **Salir sin guardar**. **No hay modo offline**: cerrar el proceso de la app puede perder entradas no confirmadas.

## Enviar para revisión

1. Verifica que el progreso esté completo, por ejemplo **8 de 8 contados**.
2. Pulsa **Guardar y enviar**. Se guardan primero los cambios de todas las filas; solo después se permite confirmar **Enviar**.
3. Espera **Conteo enviado para revisión**.

Después del envío ya no puedes editar el documento. El área queda al día si no tiene otros pendientes. El envío no cambia las existencias, las reservas ni los movimientos.

## Fecha y frecuencia

La fecha se obtiene del servidor según la zona horaria de la sucursal; no del reloj del teléfono. Un borrador anterior conserva su fecha. El flujo está pensado para contar antes de medianoche.

- **Diaria:** el artículo vuelve a quedar pendiente en una fecha nueva, después de completar el conteo correspondiente.
- **Semanal:** queda pendiente desde el día configurado hasta contarlo esa semana, de lunes a domingo. No se acumulan automáticamente las semanas anteriores.

Los artículos semanales cuyo día aún no ha llegado no se incluyen en el conteo rutinario. Si cambiaste una frecuencia con un borrador abierto, al volver a **Continuar conteo** se retiran únicamente las filas sin cantidad ni observación que ya no correspondan a esa fecha. Las cantidades y notas ya registradas se conservan.

Si administración solicita otro conteo, verás **Realizar reconteo**. Se genera un documento nuevo enlazado con el original, no se modifica el ya enviado.
