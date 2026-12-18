# Registro interno de anulaciones SRI

## Alcance

`GET/POST /api/sri/documentos/{id}/anulacion` requieren rol Administrador en JWT
y revalidan usuario, sucursal y rol activos en base. No llaman al SRI: el operador
debe confirmar una anulacion externa ya completada y registrar su referencia.
No emiten notas de credito, facturas sustitutas ni reembolsos.

Solo pedidos totalmente cobrados con un unico registro de cobro; se admiten
varias lineas de medios. Cajas cerradas, pagos parciales, propinas, nomina,
fidelizacion y consumos ambiguos requieren revision manual.

## Integridad

- Una transaccion bloquea solicitud, pedido, sesion original, documento y saldos
  de stock. El cierre de caja comparte el bloqueo de sesion.
- Se copia la cantidad base con signo invertido de cada SaleDeduction trazable
  a un SaleRestoration, con sus costos y enlaces originales. No se consultan
  recetas ni conversiones actuales. Un consumo sin enlaces o ya restituido bloquea.
- Se liberan reservas y se cancela el pedido original sin reabrir su mesa.
- Cobro, lineas y detalle se conservan con baja logica auditada; sus filtros
  existentes los excluyen de caja, ventas, rentabilidad y nuevos cobros.
- ElectronicDocument conserva XML/RIDE/correo y pasa a Cancelled. AnnulmentAuditJson
  guarda actor, fecha, motivo, referencia, totales, medios, hash y pares de
  movimientos origen/devolucion. AnnulmentRequestId es unico por sucursal.
- Repetir solicitud identica devuelve la auditoria, sin efectos nuevos. Cambiar
  datos o intentar una segunda anulacion se rechaza.
- Las lecturas del historial fiscal omiten filtros de baja del cobro, pero siempre
  filtran sucursal y documento no eliminado. Descargan evidencia original, no un
  nuevo RIDE autorizado. No se permite reintentar SRI ni reenviar anuladas.
- El reenvio de correo usa ProcessingStartedAt para excluir una anulacion
  simultanea. La anulacion no puede ejecutarse mientras haya proceso en curso.

## Despliegue y pruebas

La migracion `20261217120000_AddInvoiceAnnulmentAudit` agrega dos columnas e indice
a ElectronicDocuments. El backend aplica sus migraciones en el arranque habitual.
No hace falta una nueva APK.

Prueba en base local aislada `grimorio_checks` mediante la conexion ignorada
configurada en `CORRECTION_CHECKS_CONNECTION`:

```powershell
dotnet run --project backend/tests/OrderCorrections.Checks -- --invoice-annulment-only
node frontend/tests/invoiceAnnulment.browser.mjs
```

Los checks usan datos propios, sin llamadas SRI ni correo. Incluyen permisos,
confirmacion, concurrencia, cierre simultaneo, rollback y conservacion fiscal.
