## Consultar la caja y los pedidos pendientes

Abre **Facturación → Caja**. Requiere `Billing.Cash.View`;
el resumen de pedidos también depende del permiso `POS.Orders.View`.
Si falla su consulta, no interpretes el mensaje de error como ausencia de pedidos.

## Distinguir los importes

| Dato | Qué representa |
| --- | --- |
| Total recaudado y cobros | Cobros registrados en la sesión mostrada. |
| Recaudación por medio de pago | Distribución de esos cobros, no dinero físico en su totalidad. |
| Efectivo en caja | Fondo inicial más efectivo cobrado menos gastos en efectivo. |
| Pedidos en curso y pendiente de cobro | Pedidos activos de la sucursal, no exclusivamente de la caja seleccionada. |

Los pedidos confirmados, en preparación, listos y entregados pueden continuar
pendientes de pago. Los borradores y cancelados no forman parte de ese resumen.
Un pedido entregado no equivale a un pedido cobrado.

## Revisar otra caja

El usuario con rol **Administrador** dispone de **Consultar caja** para elegir
una sesión abierta. La etiqueta **Solo consulta** indica que se está revisando
otra sesión, no asumiendo su identidad ni su turno. Los pendientes siguen siendo
de la sucursal. Si la sesión dejó de estar abierta, elige otra o revisa el historial.

## Comprobar datos actuales

La pantalla intenta actualizarse cada 20 segundos. Usa el botón de actualización
y revisa la hora de última actualización antes de tomar una decisión. Si aparece
un error, verifica conexión y permisos; no cierres basándote en datos incompletos.

Expande una fila de **Historial de sesiones** para consultar fondo, medios,
gastos, esperado, contado, diferencia y notas disponibles. El historial de sesiones
no sustituye el [detalle de ventas](/ayuda/ventas-consultar).

Para finalizar tu turno sigue [Abrir y cerrar tu caja](/ayuda/caja-turno).

## Solicitudes de mesas desde la computadora

La campana **Solicitudes de mesas** de la barra superior permanece disponible
en Caja y en las otras pantallas del ERP. Necesitas `POS.TableRequests.View`;
para **Tomar**, **En proceso** y **Completar**, tambien `POS.TableRequests.Update`.
No basta con el permiso de consultar caja. No se asignan permisos automaticamente.

Al iniciar sesion se intenta activar **Sonido** automaticamente, sin reproducir
una frase de prueba. Si el navegador bloquea el audio, haz clic en el ERP o
activalo desde la campana. **Probar parlante** reproduce un timbre y, si **Voz**
esta activa, una frase de prueba.
Puedes dejar solo el timbre. La voz usa las voces disponibles del navegador o
Windows, priorizando espanol latinoamericano; no usa OpenAI ni pide microfono.

El walkie-talkie tiene prioridad de audio en esta pestana. Mientras hablas o
escuchas una transmision, los avisos de mesas esperan, pero la lista sigue
actualizandose. Si una transmision interrumpe un aviso, este vuelve a reproducirse
al quedar libre el canal. Desactivar Sonido descarta los avisos de audio en espera.

**Escritorio** se activa automaticamente si ya concediste el permiso. Si aun
no lo decidiste, se pide con la primera interaccion en el ERP; tambien puedes
activarlo desde la campana. Muestra notificaciones del sistema cuando el ERP
no tenga el foco o estes en otra aplicacion. El inicio automatico es silencioso;
la activacion manual permite una prueba y puedes usar **Probar notificacion de
escritorio**. Si rechazas el permiso, habilitalo
en la configuracion del sitio. Se requiere un navegador compatible y HTTPS;
para pruebas en la misma computadora sirve localhost, no una IP local por HTTP.

Los avisos de escritorio son silenciosos para respetar la prioridad del walkie.
El timbre y la voz se controlan por separado. Solo muestran mesa y tipo de
solicitud, nunca el texto personalizado. Al pulsar el aviso se intenta traer el
ERP al frente y se abre el panel de solicitudes; no se toma ni completa nada.
Los avisos ya atendidos se retiran al actualizar, y se cierran al desactivar
Escritorio, cambiar de sucursal o salir. Si lo desactivas manualmente, se respeta
durante esa sesion de la pagina. Al recargar, volver a entrar o cambiar de
sucursal vuelve a intentar activarse.

Windows y el navegador deben permitir los avisos; el modo No molestar puede
ocultarlos. Esto no es Web Push: no funciona con el ERP cerrado, la computadora
suspendida o la sesion vencida. No se reproducen avisos de solicitudes antiguas
al entrar y los cambios de estado no generan nuevas notificaciones de escritorio.

Cada solicitud nueva pendiente se anuncia una sola vez durante esa sesion de
la pagina. Las que ya estaban al entrar se muestran sin reproducir una cola de
avisos antiguos. El texto personalizado del cliente se muestra en pantalla, pero
no se lee en voz alta. Sonido y walkie se inicializan al entrar, recargar o cambiar
de sucursal. Si abres varias pestanas, desactiva los avisos y el walkie en las
adicionales para evitar audio duplicado. Una desactivacion manual se respeta
hasta la siguiente inicializacion.

El listado incluye solicitudes pendientes, tomadas y en proceso, incluso si
tienen mas de 24 horas. Los cambios de otros equipos se recuperan por SignalR,
al reconectar o volver a la ventana, con un respaldo visible cada dos minutos.
Un fallo de conexion conserva el ultimo listado y muestra una advertencia.

**Tomar** registra como responsable al usuario que esta operando el ERP; no
asigna automaticamente una mesera distinta. Puedes avisar a la mesera cercana
y marcar **En proceso**, y **Completar** cuando haya atendido la mesa.
Escuchar un aviso no toma ni completa nada. Completar una solicitud de pedido
no confirma el pedido para cocina y una solicitud de cuenta no registra un cobro.

Manten el ERP abierto, el parlante conectado y Windows sin suspender. El
navegador puede limitar el audio o conexiones en segundo plano: si el sonido
se bloquea, activalo nuevamente y usa la prueba. La computadora apagada, dormida
o el navegador cerrado no reciben estos avisos.

## Duracion de la sesion web

La configuracion del proyecto establece 480 minutos (8 horas) desde el inicio de
sesion. El VPS puede sobrescribirla con `JWT_ACCESS_TOKEN_EXPIRATION_MINUTES`.
No es un plazo desde el ultimo clic: usar el ERP o recibir avisos no lo renueva.
Tampoco existe un cierre por inactividad ni renovacion automatica implementada.
Por ejemplo, al entrar a las 08:00, con esa configuracion el acceso vence a las
16:00, aunque no se haya usado durante parte de la manana.

Al vencer el acceso, la siguiente peticion protegida lleva al inicio de sesion.
Que la pantalla siga abierta no garantiza que siga autenticada. Para recibir
avisos durante un turno, comprueba la sesion y manten el equipo sin suspender;
si vuelves a iniciar sesion, comprueba que Sonido y el walkie-talkie se hayan
activado y que el navegador no este bloqueando el audio.
