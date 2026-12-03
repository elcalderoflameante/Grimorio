# Brasa: migración de web QR a app de mesa

Estado 2026-11-10: migración funcional a app Android 0.2.0+2 de desarrollo, no desplegada en producción.

## Conservación del trabajo anterior

El desarrollo web completo quedó guardado en la rama local
`archive/brasa-web-before-kiosk-20261110`, commit `c52eb3a`. Incluye avatar,
voz, conversación, integración QR, pruebas, assets y sus licencias. No se subió
la rama. No se borraron claves locales ni se hizo rollback de la base de datos.

La rama `main` vuelve a la experiencia QR ordinaria. No incluye componentes
de Brasa, dependencias Three.js, interruptor en Sucursal ni el endpoint público
de conversación. Se mantiene el helper de identificadores compatible con LAN.
La columna del prototipo, si ya existía en una base local, queda sin uso; no
ejecutar una eliminación de datos para conseguir este cambio de interfaz.

## App independiente

El proyecto está en [mobile/virtual_waiter_app](../mobile/virtual_waiter_app/README.md).
Reutiliza el servicio de conversación validada, no la pantalla web pública.
Los servicios siguen en la API; no se duplican menús, precios o reglas de inventario.

`KioskVirtualWaiterController` expone:

- `GET /api/kiosk/virtual-waiter/tables`.
- `GET /api/kiosk/virtual-waiter/tables/{tableId}/context`.
- `POST /api/kiosk/virtual-waiter/tables/{tableId}/conversation`.
- `POST /api/kiosk/virtual-waiter/tables/{tableId}/order`: borrador confirmado,
  precios/modificadores validados, idempotencia transaccional y avisos al personal.
- `POST /api/kiosk/virtual-waiter/tables/{tableId}/request`: solicitud confirmada
  del catálogo ordinario, control de solicitud activa y avisos existentes.

Requiere autenticación existente y permiso `POS.Tables.Manage`, toma sucursal del
JWT y resuelve la mesa y su token en el servidor. No devuelve el token QR. Todas
las rutas están bloqueadas fuera de Development y con `Kiosk:Enabled` apagado.
La app no almacena contraseña ni JWT en disco. La clave de IA nunca sale del servidor.
La memoria de conversaciones y límites continúa siendo por proceso; producción
requerirá revisar persistencia, sesiones de mesa y despliegue de varias instancias.

No se ha reactivado el interruptor de sucursal del prototipo ni reutilizado el
login/PIN del kiosco biométrico para otro propósito. Las otras apps no cambian.

## Migrado a la APK

- Conversación de varios platos, preguntas sobre opciones, mensajes breves y propuestas.
- Voz Android con consentimiento, envío al terminar la frase, pausa y control de TTS.
- Avatar anterior en Three.js empaquetado en WebView local sin acceso a JWT,
  API, micrófono, navegación externa ni clave de IA; solo recibe estado de animación.
- Identidad del restaurante, ilustración propia y fuentes empaquetadas con licencias.
- Menú, carrito editable, confirmación de borrador y solicitudes; consulta de estado.

Ninguna frase por sí sola envía pedidos ni solicitudes: la confirmación táctil es
obligatoria. Con pedido abierto se conserva la restricción existente: el mesero
atiende los agregados. No se modificó el motor de promociones, inventario o cobros.

## Antes de Producción

Validar en tablet física; vinculación con credencial revocable limitada a mesa;
configuración protegida; ciclo de clientes, privacidad y modo kiosco Android;
persistencia de pendientes ante reinicios y despliegue de varias instancias.
JWT, conversación y carrito son por ahora de sesión en memoria. Un envío interrumpido
seguido de cierre forzado requiere revisar ERP antes de reenviar. No se publicó una
APK de producción. El modelo Meshy no se descargó: se usa el avatar procedural
preservado, no se promete la apariencia de aquella referencia.

## Verificar

`backend/tests/Kiosk.Checks` usa un host HTTP aislado, autenticación, mediador y
proveedor de IA ficticios: no base de datos ni saldo. Comprueba acceso, sucursal,
mesas, límites de entrada, bloqueo de producción, repetición del turno y ausencia
del endpoint público y escrituras privadas hacia los comandos existentes. Las pruebas
Flutter y QR usan datos simulados. El avatar tiene pruebas de píxeles, movimiento,
habla y pausa con Playwright. Voz física y WebView Android requieren aceptación
en el dispositivo; las pruebas automatizadas no consumen saldo.
