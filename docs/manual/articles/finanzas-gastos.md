## Registrar gastos y revisar resultados

En **Finanzas → Gastos** consulta con `Finance.Expenses.View`, crea con
`Finance.Expenses.Create` y anula con `Finance.Expenses.Cancel`.
Los centros y categorías se mantienen en **Configuración**, con sus permisos
de consulta y gestión.

## Registrar el egreso

1. Comprueba que el gasto no esté ya registrado ni duplicado desde otro proceso.
2. Abre **Nuevo gasto** e indica fecha, valor, medio de pago, centro de costo y
   categoría. Agrega beneficiario, documento y notas que expliquen el concepto.
3. Para efectivo comprueba tu sesión abierta. El formulario vincula esa sesión
   cuando corresponde; no supongas que cualquier gasto reduce la caja que miras.
4. Guarda una sola vez y verifica su estado y clasificación.

Un gasto registrado en efectivo asociado a una sesión interviene en su esperado.
Tarjetas y transferencias no son billetes retirados de la caja.
Anular requiere revisar el efecto y la respuesta del servidor; no anules para
ocultar una diferencia sin investigar.

## Anular un gasto

La anulación conserva el registro, el responsable, la fecha y el motivo; no borra
el gasto definitivamente. Si está vinculado a una caja, debe estar abierta y
pertenecer al usuario que anula, incluso si es administrador. Una caja cerrada
no se modifica por esta vía. El servidor informa el motivo si rechaza la operación.

## Pago al motorizado

En un pedido a domicilio, **Pago al motorizado** requiere `Finance.Expenses.Create`.
Registra el valor real pagado, separado del domicilio cobrado al cliente.
En efectivo requiere tu propia caja abierta; sin ella el guardado queda bloqueado.
Una transferencia no retira efectivo de caja y no requiere vincular una sesión.
Solo puede existir un gasto de motorizado vigente por pedido; anula el anterior
antes de reemplazarlo, respetando las condiciones de su caja.

## Interpretar los informes

Usa fechas, centro, categoría y estado para delimitar la consulta. Comprueba
qué período y filtros se aplican antes de comparar cifras.
**Resultados**, **Centros** y las vistas de **Rentabilidad** no son equivalentes
al saldo físico de caja. Costos de recetas, gastos y ventas tienen alcances distintos.

La revisión de resultados no sustituye la contabilidad ni demuestra una utilidad
definitiva si faltan compras, costos o egresos. No modifiques recetas históricas
para hacer coincidir un informe: revisa sus fuentes.

Consulta [Cierre de caja](/ayuda/caja-turno) y
[Compras y cantidades](/ayuda/compras-registrar).
