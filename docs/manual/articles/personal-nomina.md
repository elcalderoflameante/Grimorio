## Empleados y acceso al ERP

Desde **Personal**, abre la ficha del empleado y revisa **Acceso al ERP**.
Puedes conservarlo sin acceso, crear un usuario con correo, contrasena temporal
y roles, o vincular una cuenta existente que no este ligada a otro empleado.
Crear acceso requiere `Admin.Users.Create` y `Admin.Users.Update`; vincular,
reactivar o inactivar una cuenta desde la ficha requiere `Admin.Users.Update`.
Los permisos de Personal siguen siendo necesarios para guardar la ficha.
Vincular una cuenta conserva su estado y sus roles; no la reactiva por si solo.

La contrasena temporal debe cambiarse en el primer ingreso. Los roles de acceso
al ERP son distintos de los roles de trabajo o asignaciones de horarios.

Al inactivar al empleado o registrar una fecha de salida efectiva, tambien se
inactiva su usuario y se revocan sus sesiones y notificaciones. No se borran las
ventas, asistencias ni roles de pago anteriores. No se permiten fechas futuras
de salida: este registro aplica la baja al guardar, no programa una tarea.

Para un reingreso, retira la fecha de salida y activa al empleado. Su usuario
permanece inactivo hasta elegir **Reactivar usuario** y guardar; revisa antes
sus roles. Las sesiones anteriores no vuelven a ser validas. No se puede dar
de baja el propio acceso desde Personal ni al ultimo administrador activo.

## Uniformes entregados al empleado

En **Personal > Empleados**, abre un empleado ya guardado y entra en
**Uniformes**. El acceso de consulta requiere `RRHH.Employees.View`; registrar
entregas, devoluciones o anulaciones requiere `RRHH.Employees.Update`.

1. En **Nueva entrega**, indica la fecha y agrega las prendas con talla,
   cantidad, estado nuevo/usado, condicion y observaciones. Marca si debe devolverlas.
2. Guarda y revisa los totales entregados, devueltos, en poder del empleado y
   pendientes de devolucion. Las prendas sin requisito de devolucion tambien
   figuran en poder del empleado hasta registrar su devolucion voluntaria.
3. Descarga el acta desde el icono de cada entrega para imprimir y firmar.
   El PDF refleja las condiciones originales de la entrega; no es una firma digital.
4. Para devolver, usa la accion de la prenda e indica cantidad, fecha, estado,
   condicion y observaciones al recibirla. Se permiten devoluciones parciales;
   el sistema impide devolver mas de lo pendiente y conserva el historial.

Una entrega equivocada puede anularse con motivo mientras no tenga devoluciones;
no se elimina el registro. Un empleado inactivo no puede recibir nuevas entregas,
pero si devolver prendas. Al preparar su baja se muestra un aviso si hay prendas
pendientes; ese aviso no bloquea la baja ni genera descuentos en nomina.

Si se pierde la conexion al guardar, conserva este navegador y usa **Verificar /
reintentar**. El mismo identificador evita duplicar la entrega o devolucion.
Este control es de custodia por empleado: no modifica inventario de cocina,
caja ni nomina, ni administra compras o existencias de un almacen de uniformes.

## Revisar el rol de pagos

Usa el buscador de empleados por nombre o posicion. Al seleccionar uno, el
encabezado conserva empleado, periodo, neto y estado durante la consulta.
Los conceptos se presentan como ingresos y descuentos; esto no recalcula ni
modifica los valores. Los roles autorizados o pagados mantienen sus bloqueos.

Entra en **Personal → Nómina → Rol de pagos** con el acceso
`RRHH.Payroll.View`. Las operaciones siguen los controles del servidor;
el nombre del permiso no autoriza por sí solo saltar estados del rol.

1. Selecciona el mes y año y revisa los empleados del período.
2. Comprueba horarios, incidencias de asistencia y configuración de nómina.
3. Revisa adelantos, consumos y ajustes, con su concepto y valor.
4. Genera el rol del empleado y revisa sus componentes antes de autorizar.
5. Autoriza solamente tras la revisión responsable.
6. Para marcar como pagado adjunta el comprobante solicitado y confirma el
   resultado. Marcar el rol no realiza una transferencia bancaria.

Si un consumo ya se registró desde un cobro con descuento de empleado, revisa
su origen antes de introducirlo manualmente: no dupliques la deducción.
Una corrección ordinaria de medios de pago no sirve para modificar esos consumos.

Los cambios de parámetros deben revisarse antes de generar el período. No
supongas que editar configuración recalcula automáticamente roles ya autorizados
o pagados. Verifica el estado y los controles disponibles antes de cambiar registros.

La guía describe el flujo del ERP, no establece remuneraciones, beneficios,
porcentajes legales ni obligaciones laborales vigentes. Su determinación y la
aceptación del resultado corresponden a la persona responsable de nómina.

Conserva comprobantes y datos salariales en los accesos internos autorizados.
Consulta [Horarios](/ayuda/personal-horarios) y [Asistencia](/ayuda/personal-asistencia).
