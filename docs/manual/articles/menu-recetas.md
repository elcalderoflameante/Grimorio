## Configurar platos, recetas y combos

En **Menú**, consulta **Categorías**, **Ítems y recetas**, **Subrecetas** y
**Rentabilidad**. Leer ítems requiere `Menu.Items.View`; modificarlos,
`Menu.Items.Manage`. Los catálogos de inventario necesitan sus propios permisos.

## Crear o revisar un plato

1. Define categoría, nombre temático y **Nombre general / fiscal**.
2. Revisa precio, **Tarifa de IVA**, imagen y **Estación destino**.
3. Comprueba **Activo**, **Disponible para venta** y **Visibilidad de venta**.
   Un producto de **Solo recompensas** no es una venta ordinaria del menú.
4. Guarda y abre su receta para registrar ingredientes o subrecetas con cantidad
   y unidad compatible. Revisa rendimientos y costos antes de vender.
5. Configura modificadores para términos, sabores o tamaños y sus reglas de
   selección obligatoria, mínimos, máximos y consumos.

La receta base y los consumos adicionales se suman. No registres el mismo insumo
en la base y otra vez en una opción si no deseas descontarlo dos veces.
**Cantidad según** permite relacionar consumos con una selección de tamaño;
no es una conversión automática entre unidades incompatibles.

## Activos e historial

La lista de items muestra solo los activos al abrirla. Activa **Mostrar inactivos**
para incluir tambien los desactivados y poder consultarlos o reactivarlos.
Desactivar no borra pedidos, cobros ni ventas anteriores: esos registros siguen
disponibles en el historial de ventas y su rentabilidad.

Un item que tenga pedidos, ventas o tareas historicas como componente de un combo
no se puede eliminar; debe desactivarse. La proteccion tambien considera registros
historicos con baja logica. Los items sin uso ni referencias de otros combos
pueden eliminarse con confirmacion.

La rentabilidad del catalogo describe la oferta actual y mantiene sus propios
filtros; no debe confundirse con el reporte historico de ventas.

## Combos

Selecciona componentes y fija sus opciones o deja **Cliente elige** cuando
corresponda. No se admiten combos anidados. El precio adicional de una opción
no se suma al precio del combo como en una venta individual.

Las tareas de preparación pueden repartirse entre estaciones, pero el cobro
conserva la línea del combo. Revisa opciones y disponibilidad de cada componente.
Los pedidos guardan su preparación y consumos: editar la receta después no debe
usarse como forma de corregir pedidos anteriores.

Prueba un plato individual y un combo con todas sus opciones antes de ponerlos
disponibles. Consulta [Inventario](/ayuda/inventario-catalogos) y
[Producción](/ayuda/inventario-produccion).
