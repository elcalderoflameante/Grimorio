# Frontend Grimorio

Aplicacion web administrativa para operaciones internas de Grimorio.

## Web pública del restaurante

- `/`: portada de El Caldero Flameante, adaptable a móvil, con selección de platos, experiencia, micheladas y contacto.
- `/login` y `/dashboard`: acceso interno existente. `/mesa/:token`: atención QR existente.
- Contenido y contacto: `src/pages/restaurantContent.ts`. El horario queda vacío hasta confirmación. WhatsApp usa el prefijo de Ecuador; las redes usan el identificador facilitado por el propietario. El mapa utiliza el enlace directo de Google Maps facilitado por el propietario.
- Diseño «Experiencia cinematográfica»: `src/pages/RestaurantHome.css`, con estilos limitados a la página pública, negro cálido, dorado y adaptación a móvil. Conserva el enlace condicional de recompensas y `VITE_ERP_APP_URL` para el acceso interno.
- Fotos y video actuales: `public/restaurant/alquimia/`; derivados optimizados de los originales del propietario. Rutas y selección de platos en `restaurantContent.ts`. Video de 25 segundos con controles, imagen de portada y `preload="none"` (sin reproducción automática). Nombres descriptivos de platos, sin precios ni disponibilidad inventados. Consultar `docs/restaurant-images.md` para procedencia y conversión.
- Esta primera fase es visual: no incluye carrito, pagos ni envío de pedidos al ERP. Los enlaces sociales y de mapa requieren comprobación del propietario antes de publicar.
- Ejecutar `npm run dev` y abrir la raíz para revisar. La publicación en el dominio y su configuración DNS no forman parte del cambio local.

## Stack

- React 19
- TypeScript
- Vite
- Ant Design
- Axios
- SignalR (`@microsoft/signalr`)

## Scripts

```bash
npm run dev
npm run build
npm run lint
npm run preview
```

## Estructura principal

```text
src/
|-- components/
|-- context/
|-- pages/
|-- services/
|-- types/
`-- utils/
```

## Convenciones

- Clientes HTTP con sufijo `Api` (ejemplo: `userApi`, `tableServiceApi`).
- Tipos compartidos centralizados en `src/types/index.ts`.
- Hooks de contexto separados de providers cuando aplique (ejemplo: `useAuth`).
- Toda nueva pagina/componente debe compilar sin errores de TypeScript y sin warnings de lint.

## Integracion con backend

- URL API por `VITE_API_URL` en `.env`.
- En local, valor sugerido: `http://localhost:5186/api`.

## Notas de mantenimiento

- Evitar reintroducir nombres `*Service` para clientes HTTP del frontend.
- Registrar cambios importantes del modulo en `CHANGELOG.md` raiz.

La carta lista las sucursales activas con menú público habilitado y consulta los platos marcados como «Mostrar en la web» del local seleccionado. En CloudCone, configura `PUBLIC_MENU_BRANCH_ID` para elegir el local predeterminado. Si no apunta a una sucursal publicada, se usa la primera por nombre. La búsqueda opcional usa las coordenadas guardadas en el ERP y recomienda un local dentro de 5 km en línea recta. La ubicación se calcula en el navegador. Solo la elección manual se recuerda entre visitas. Se requiere la migración existente `AddPublicMenuVisibility`.
