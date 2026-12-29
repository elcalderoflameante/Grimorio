# Grimorio Estaciones

Aplicacion Flutter para estaciones de cocina/barra. Muestra items pendientes por estacion, recibe eventos en tiempo real del hub de cocina y permite actualizar estados.

## Verificacion

Desde `mobile/station_app`:

```powershell
flutter analyze
flutter test --dart-define=API_BASE_URL=http://localhost/api
```

Las pruebas usan servicios simulados; no requieren un backend en localhost.
Cubren pedidos nuevos y adicionales, correcciones de modificadores, cambios de
mesa, observaciones, cancelaciones, recuperacion de pedidos al reconectar,
actualizaciones concurrentes y pantallas
de tablet de 1024x600 y 1280x800.

La interfaz usa un modo compacto para pantallas de cocina: tarjetas de 170 px,
barra lateral reducida y controles densos, sin truncar nombres de componentes
de combos, modificadores ni observaciones.

Los modificadores usan fondo celeste y texto oscuro. Las observaciones usan
fondo amarillo y texto oscuro en negrita: la nota general aparece arriba y
las notas de cada plato se alinean con sus modificadores. La barra superior
muestra la version instalada a la izquierda de la columna de completados.

En el menú de la pantalla KDS, `Tamaño de presentación` permite elegir
Automático, Compacto, Normal o Grande. La preferencia se guarda únicamente en
el dispositivo; el modo Automático selecciona el perfil según el espacio útil
reportado por Android.

Si se pierde la conexión con el servidor, la app conserva las comandas visibles
y reintenta automáticamente con esperas de 2, 5, 10 y 30 segundos. Al recuperar
la conexión vuelve a consultar pedidos activos y completados, sin intervención
del usuario. Los cambios de estado que fallen por una interrupción temporal se
mantienen pendientes y se reintentan con la misma espera progresiva; el plato
permanece bloqueado hasta que el servidor confirme el cambio.

Antes de distribuir una APK, comprobar en una tablet real:

1. Login por sucursal, usuario y PIN; seleccion de varias estaciones.
2. Pedido con modificadores, nota general y observaciones por plato.
3. Preparacion parcial desde Alexa y desde la pantalla, incluyendo cancelacion.
4. Desconectar Wi-Fi, modificar un pedido y reconectar: verificar pantalla e historial.
5. Avisos de voz para nuevos pedidos, adicionales, correcciones de opciones,
   cambios de mesa y cambios de observaciones.
6. Deteccion de una version superior, descarga, validacion SHA-256 y apertura
   del instalador de Android.
7. Al agregar platos a un pedido activo, el reloj superior conserva la espera
   del plato activo mas antiguo y avanza al siguiente cuando aquel queda listo.

La voz de la app reproduce avisos; los comandos de voz se gestionan con Alexa.
El canal general funciona en modo de solo recepción: se conecta automáticamente
después del login y no solicita micrófono ni muestra controles para transmitir.
La recepción se mantiene en segundo plano sin mostrar una barra de estado, para
no quitar espacio ni provocar desbordes en televisores y TV Box.

## Build de produccion Android

El icono de Android usa `assets/branding/kds-cocina.png` como original de
1024x1024. Para regenerar los PNG por densidad desde PowerShell, ejecutar
`./tool/generate_launcher_icons.ps1`. El generador conserva la transparencia
PNG. Se usan iconos convencionales transparentes para que Fire OS conserve
el contorno de la ilustracion sin agregar un recuadro de fondo.

La APK no se publica en Play Store. Se genera firmada y se sirve desde el frontend del ERP en:

```text
/downloads/grimorio-estaciones.apk
```

### 1. Crear la llave de firma

Ejecutar una sola vez y guardar la llave en un lugar seguro:

```powershell
cd mobile\station_app
keytool -genkey -v -keystore android\app\grimorio-estaciones-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias grimorio-estaciones
```

La llave `android\app\grimorio-estaciones-release.jks` no debe subirse al repositorio. Android usa esta misma llave para permitir actualizaciones futuras sobre la APK instalada.

### 2. Configurar `key.properties`

Copiar el ejemplo:

```powershell
Copy-Item android\key.properties.example android\key.properties
```

Editar `android\key.properties` con las claves reales:

```properties
storePassword=...
keyPassword=...
keyAlias=grimorio-estaciones
storeFile=../app/grimorio-estaciones-release.jks
```

### 3. Generar la APK

Usar la URL publica real del API. Debe terminar en `/api`, igual que la app de meseros. La app deriva la URL de hubs desde esa base.

```powershell
flutter build apk --release --dart-define=API_BASE_URL=https://erp.elcalderoflameante.com/api
```

Salida esperada:

```text
build\app\outputs\flutter-apk\app-release.apk
```

### 4. Publicarla en el ERP

Copiar la APK al frontend con el nombre estable que usa el boton de descarga:

```powershell
New-Item -ItemType Directory -Force ..\..\frontend\public\downloads
Copy-Item build\app\outputs\flutter-apk\app-release.apk ..\..\frontend\public\downloads\grimorio-estaciones.apk
```

Despues de desplegar el frontend, la APK queda disponible en:

```text
https://erp.elcalderoflameante.com/downloads/grimorio-estaciones.apk
```

## Vencimiento y renovacion de sesion

La duracion la define `JWT_ACCESS_TOKEN_EXPIRATION_MINUTES` del backend (480 minutos,
ocho horas, por defecto). La app toma el vencimiento del JWT; usarla no extiende
automaticamente la sesion. Cinco minutos antes aparece un aviso con cuenta regresiva,
`Continuar sesion` y `Cerrar sesion`, visible tambien cuando hay una receta abierta.

Solo la confirmacion solicita `POST /api/auth/kds/renew` con el token vigente.
El servidor comprueba tipo de cliente KDS, usuario y empleado activos, version de
acceso, sucursal, roles y permiso actual de cocina. Emite otro JWT con el periodo
configurado contado desde la renovacion. No acepta tokens vencidos ni utiliza el
endpoint general `/auth/refresh`. No se guarda el PIN.

Si no hay respuesta, la app vuelve al login al vencer el token y cierra los dialogos
abiertos. Un fallo de red al renovar conserva el vencimiento anterior y permite
reintentar; una respuesta tardia no restaura una sesion ya cerrada. Al volver del
segundo plano se comprueba de nuevo el vencimiento. Un rechazo de autenticacion al
reconectar vuelve al PIN en vez de iniciar reintentos indefinidos.

Se conservan sucursal, usuario y estaciones para el siguiente login, siempre
validando la lista actual de usuarios. Cambiar de sucursal descarta las estaciones
anteriores. La conexion de cocina del servidor tambien se cierra al vencer su JWT;
la app reconecta con el token nuevo despues de una renovacion confirmada.

Desplegar el backend antes de distribuir una APK con este flujo. No requiere
migraciones. Pruebas: `test/session_expiry_test.dart` y
`backend/tests/KdsSession.Checks` (HTTP real y PostgreSQL temporal aislado).

## Combos en el monitor

Los componentes se agrupan por la linea de combo del pedido, con el nombre y la
cantidad del combo como encabezado. Una etiqueta identifica la promocion aplicada;
el detalle muestra los componentes indentados, sus opciones y observaciones.
Dos lineas distintas del mismo combo no se mezclan.

Cada componente conserva su estado y consulta de receta. El encabezado es solo
informativo y no cambia todos los platos a la vez. El contador de listos corresponde
a los componentes visibles en las estaciones seleccionadas, no a otras estaciones.
Los componentes listos bajan dentro de su combo; los grupos completos pasan debajo
de los activos. El historial mantiene la misma agrupacion.

El API y los eventos `kitchen:new-items` incluyen `comboOrderItemId`, `comboName`,
`comboQuantity`, `componentName` y `promotionName`. Se conserva `itemName` para los
clientes anteriores. Si esos campos no existen, la app conserva la vista plana,
sin deducir relaciones a partir de nombres. No hay migraciones; desplegar el backend
actualizado antes de distribuir una APK con el arbol de combos.

Las pruebas de agrupacion, reconexion, acciones individuales e historial estan en
`test/combo_grouping_test.dart`; las de contrato y flujo por estaciones, en
`backend/tests/ComboWorkflow.Checks` (solo base temporal aislada).

## Consulta de recetas

Disponible desde Grimorio KDS `1.0.20+21`.

Cada plato tiene un boton de libro con la etiqueta `Ver receta`. Abre una
ventana de consulta sin cambiar su estado ni interrumpir la recepcion de pedidos.
En componentes de combos se consulta la receta del componente, no la del combo.

La ventana muestra foto y descripcion cuando existen, ingredientes por porcion,
subrecetas y pasos de preparacion configurados en el ERP. Las cantidades no se
multiplican por las unidades de la comanda. Si falta una conversion de unidades,
los ingredientes de la subreceta se muestran sin inventar cantidades.

Las opciones y observaciones actuales del plato y del pedido aparecen aparte de
la receta base. No se recalcula la receta segun los modificadores. Una receta ya
cargada permanece visible si se pierde la conexion mientras la ventana esta
abierta; volver a abrirla requiere consultar el servidor. Los errores ofrecen
reintento y las recetas vacias muestran un estado especifico.

El backend expone `GET /api/pos/ordenes/items/{id}/receta` con el permiso
`POS.Kitchen.View`, limitado a la sucursal del usuario y sin precios ni costos.
No requiere migraciones ni permisos de administracion del menu. Desplegar este
endpoint antes de distribuir una APK con la consulta de recetas.

Pruebas de la ventana, reintento, aislamiento de acciones y adaptacion a pantalla:

```powershell
flutter test --no-pub --dart-define=API_BASE_URL=http://localhost/api
```

Las comprobaciones de datos, componentes y aislamiento de sucursal estan en
`backend/tests/KitchenRecipe.Checks`.

## Actualizaciones

Grimorio KDS `1.0.24+25` avisa cinco minutos antes de vencer la sesion y permite
renovarla al confirmar. Sin respuesta vuelve al PIN, conservando sucursal, usuario
y estaciones, sin guardar el PIN. Desplegar primero el backend con `/auth/kds/renew`
y despues el frontend con la APK y el manifiesto actualizados. No requiere migraciones.

Grimorio KDS `1.0.23+24` agrupa los combos en arbol en la cola y en el historial.
Cada componente conserva su estado, opciones, observaciones y receta. Desplegar
primero el backend con los campos de agrupacion y despues el frontend con la APK
y el manifiesto actualizados. No requiere migraciones.

Grimorio KDS `1.0.22+23` incorpora un reloj `HH:mm` en la barra superior, antes
del control de voz. Usa la hora local del dispositivo y se reajusta al volver a
la app. Su actualizacion es independiente de las tarjetas de pedidos. No requiere
cambios de backend ni migraciones.

Grimorio KDS `1.0.21+22` identifica los pedidos completados como `A domicilio`
o `Para llevar` junto al numero y conserva la mesa o el cliente cuando existen.
El titulo permite varias lineas; el boton de detalle tiene un icono de 22 px y
un area de clic de 36 x 36 px. Este ajuste no requiere cambios de backend.

Para actualizar la app instalada en tablets o pantallas de estacion:

1. Mantener la misma llave `.jks`.
2. Subir `version` en `pubspec.yaml`, por ejemplo `1.0.1+2`.
3. Volver a ejecutar `flutter build apk --release --dart-define=API_BASE_URL=https://erp.elcalderoflameante.com/api`.
4. Reemplazar `frontend\public\downloads\grimorio-estaciones.apk`.
5. Desplegar el frontend.

La app consulta `/downloads/station-version.json` al abrir y cada seis horas.
Despues de copiar la APK, actualizar en ese archivo `versionCode`,
`versionName` y el hash obtenido con:

```powershell
Get-FileHash ..\..\frontend\public\downloads\grimorio-estaciones.apk -Algorithm SHA256
```

La primera version que incorpora el actualizador debe instalarse manualmente.
Las siguientes se descargan desde la app y solo requieren confirmar el
instalador de Android. Si el dispositivo lo solicita, habilitar una sola vez
`Instalar aplicaciones desconocidas` para Grimorio KDS.

Android solo aceptara la actualizacion si la nueva APK esta firmada con la misma llave y tiene un `versionCode` mayor.

## Instalacion en dispositivos

En cada dispositivo Android:

1. Abrir el ERP desde el navegador.
2. Entrar a `POS > Estaciones`.
3. Descargar la APK desde `Descargar APK estaciones`.
4. Permitir instalacion desde el navegador si Android lo solicita.
5. Instalar la aplicacion.
