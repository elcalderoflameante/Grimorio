# Grimorio Brasa: app de mesa

Versión 0.2.0+2, **solo desarrollo**, independiente de la web QR. Flutter Android,
Gradle 8.14, AGP 8.11.1 y Kotlin 2.2.20. Las otras apps no cambian.

## Incluido

- Identidad de El Caldero Flameante: salón encantado ilustrado, logo, fuentes
  Cinzel/Lato empaquetadas, verde bosque, vino y detalles dorados.
- Acceso ERP y selección de mesa activa de la sucursal del JWT con
  `POS.Tables.Manage`. Contraseña y JWT solo en memoria.
- Conversación por texto o voz: varios platos por frase, preguntas breves sobre
  términos, acompañamientos y otras opciones del menú real.
- Voz Android con consentimiento, envío al terminar la frase sin pulsar Enviar,
  turnos de escucha/habla y pausa por silencio, error, navegación o segundo plano.
  No es escucha permanente. Selección de voz y velocidad; voces en línea apagadas
  por defecto. Se prefiere es-EC, es-MX o es-US según lo instalado.
- El reconocimiento puede usar servicios de Android. No se promete STT sin Internet
  ni acento ecuatoriano. La calidad de voz depende del motor y voces de la tablet.
- Avatar procedural anterior, local, de medio cuerpo, con respiración, parpadeo
  y boca animada durante TTS, acompañada por eventos de progreso del habla.
  No es sincronización fonética precisa ni el modelo de Meshy, que no se descargó.
- Menú con búsqueda, categorías, fotos y disponibilidad; carrito con cantidades,
  opciones e indicaciones. Revisión y confirmación táctil antes de enviar.
- El ERP valida precios, stock y opciones y crea el borrador para confirmación
  del personal. No se manda automáticamente a cocina.
- Solicitudes confirmadas: servilletas, salsas, contenedor, cuenta y mesero.
  Consulta de pedido y solicitud activos, actualizada cada 30 segundos.
- Reintentos conservan los identificadores de conversación y pedido. Un envío
  incierto bloquea la edición hasta resolverlo; un rechazo explícito permite revisar.

OpenAI solo se configura en el backend. Fondo, fuentes y avatar no hacen llamadas
externas. Los servicios de voz Android son independientes de OpenAI.

## Ejecutar en Desarrollo

1. En el entorno local del backend, `Kiosk__Enabled=true`.
2. Conservar `VirtualWaiter__Enabled`, `VirtualWaiter__AllowPaidRequests`,
   `VirtualWaiter__ApiKey`, `VirtualWaiter__Model` y sus límites.
   No incluir claves en Dart, APK, Git ni comandos compartidos.
3. Backend en **Development**, desde la raíz:

```powershell
dotnet run --project backend/Grimorio.API --urls http://0.0.0.0:5186
```

4. Desde esta carpeta:

```powershell
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:5186/api
```

`10.0.2.2` sirve para el emulador. En tablet física sustituir por la IP LAN del
equipo y revisar firewall. HTTP solo en debug; release requiere HTTPS.
El catálogo conserva las reglas de menú/pedidos QR habilitados en Sucursal.
No exponer puertos a Internet ni entregar este acceso administrativo a clientes.

## Prueba Manual

1. Elegir una mesa de prueba sin pedido activo.
2. Pedir varios platos y responder términos y acompañamientos.
3. Activar micrófono y probar lo mismo hablando, sin usar Enviar. Probar también
   Pausar, segundo plano y permiso denegado; siempre queda disponible texto.
4. Revisar propuesta, editar o quitar platos y comprobar cantidades y total.
5. Confirmar **solo en una base de prueba**, y verificar borrador y aviso en ERP.
6. Solicitar servilletas y comprobar la actualización cuando el personal atienda.

El chat real consume saldo con IA pagada habilitada. Confirmar pedidos o solicitudes
**sí escribe** en la base configurada: no hay recepción ficticia ni modo demo.

## Compilar y Verificar

```powershell
flutter analyze --no-pub
flutter test --no-pub
flutter build apk --debug --no-pub --dart-define=API_BASE_URL=http://10.0.2.2:5186/api
```

APK: `build/app/outputs/flutter-apk/app-debug.apk`. Es de pruebas, no de producción.
Si cambia el código del avatar, ejecutar `npm ci` y `npm run build` desde `avatar`
antes de compilar Flutter. El bundle se conserva en `assets/avatar`.
Licencias Three.js y tipografías incluidas; ilustración generada para el proyecto.

Tests sin base ni IA pagada: Flutter cubre acceso, propuestas, carrito, importes,
modificadores, reintentos y pantallas a 390/1024/1280px. Host HTTP privado:
`backend/tests/Kiosk.Checks`. Desde la raíz, con Playwright instalado:

```powershell
node mobile/virtual_waiter_app/avatar/check.browser.mjs
```

Comprueba canvas no vacío, encuadre, movimiento, boca, pausa y cero solicitudes
de red. Capturas Flutter opcionales mediante
`flutter test --update-goldens --dart-define=BRASA_CAPTURE=true`, en `.tmp/kiosk-ui`.

## Pendiente Antes del Piloto VIP

- Vinculación permanente dispositivo/mesa con credencial limitada y revocable,
  configuración protegida y administración desde ERP.
- Persistencia de borradores e identificadores de envío ante cierre forzado/reinicio.
  Ahora están en memoria: después de un envío interrumpido seguido de cierre,
  revisar el pedido en ERP antes de reenviarlo.
- Ciclo de atención entre clientes, privacidad, bloqueo Android/MDM y firma
  de producción. No es todavía Android LockTask.
- Pruebas reales de micrófono, voces, permisos, WebView y rendimiento en tablet.
- Agregados a pedidos abiertos y promociones siguen atendidos por el mesero.
  Esta migración no modifica cobros ni el motor promocional.

Todas las rutas del kiosco siguen bloqueadas fuera de Development.
