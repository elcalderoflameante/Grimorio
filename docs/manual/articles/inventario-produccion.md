## Producir elaborados a partir de insumos

Abre **Inventario → Producción**. Registrar usa `Inventory.Production.Create`
o el permiso de movimientos admitido por el servidor. Consultar y gestionar
recetas tienen permisos separados; las recetas restringidas tienen control
adicional. No se concede acceso a ellas por leer esta guía.

## Preparar la receta

La persona administradora autorizada configura **Producto elaborado**,
**Rinde**, unidad, acceso, insumos, cantidades y pasos. Revisa que la receta
represente el rendimiento real y que no duplique consumos de una subreceta.
No uses una receta de producción para cambiar una receta del menú ya vendida.

## Registrar un lote

1. Abre **Registrar producción** y selecciona la receta.
2. Selecciona **Bodega origen insumos** y **Bodega destino producto**.
3. Introduce la cantidad producida y su unidad; revisa el rendimiento y los
   insumos necesarios antes de confirmar.
4. Registra una observación para identificar el lote y guarda una sola vez.
5. Consulta el historial y los movimientos de los insumos y del elaborado.

Antes de confirmar, comprueba el resumen de producto, cantidad, unidad y
bodegas. Es una vista de los datos seleccionados, no una estimación nueva de
costos. El registro y el cálculo de costos mantienen las validaciones del servidor.

Esta operación consume insumos e ingresa producto elaborado. No es un conteo
ni una reserva de trabajo. No la repitas porque la pantalla tarde en responder:
consulta primero el historial. Si falla, verifica cantidades, conversiones,
permisos y existencias antes de intentar nuevamente.

La ficha operativa permite consultar instrucciones según los permisos.
No compartas archivos de recetas restringidas fuera del personal autorizado.

Consulta [Movimientos](/ayuda/inventario-movimientos) y
[Platos y recetas](/ayuda/menu-recetas).
