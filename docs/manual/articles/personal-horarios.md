## Mantener empleados y planificar turnos

En **Personal → Empleados** consulta con `RRHH.Employees.View`. Crear, modificar
y eliminar tienen permisos separados. **Posiciones** y **Horarios** también
requieren sus accesos, incluido `RRHH.Scheduling.View` para la planificación.

## Preparar las personas

En **Empleados**, busca por nombre completo, cedula o correo. La busqueda se
realiza en toda la sucursal, no solo en la pagina visible. La tabla muestra
activos inicialmente; **Mostrar inactivos** incluye tambien los inactivos.
En movil, despliega una fila para ver cedula, posicion y usuario vinculado.
La ficha conserva el encabezado y las acciones al recorrer el formulario.

1. Busca la ficha existente antes de crear un empleado.
2. Completa sus datos laborales y revisa estado, roles de trabajo y disponibilidad.
3. Distingue rol de trabajo de rol de acceso: asignar un puesto o turno no concede
   permisos del ERP. La cuenta se gestiona en **Administración → Usuarios**.

## Uniformes por empleado

En la ficha del empleado guardado, abre **Uniformes** para consultar prendas
entregadas, cantidades, tallas, estado y devoluciones. Revisa el procedimiento
de [entregas, actas y devoluciones](/ayuda/personal-nomina).
Este registro de custodia no altera inventario de cocina ni nomina.

## Planificar

En **Turnos > Horarios**, la vista **Agenda** permite elegir un dia y consultar
los nombres completos, horas, area y rol de trabajo. Toca un turno para abrir
su edicion habitual. En pantallas pequenas, las vistas de semana y mes usan
esta presentacion por dia. La exportacion PDF conserva el formato semanal.
La agenda no genera ni reasigna turnos automaticamente.

1. En **Horarios → Configuraciones** revisa áreas, roles, plantillas,
   disponibilidades, fechas especiales y parámetros.
2. En **Turnos** selecciona el período y revisa los turnos existentes.
3. Antes de generar confirma plantillas, cupos y días futuros del mes. La
   generación no está disponible para meses pasados.
4. Revisa los resultados; generación parcial o advertencias requieren comprobar
   quién quedó sin cubrir y por qué.
5. Al agregar o editar revisa empleado, fecha, área, rol, inicio, fin y descansos.
   No dupliques un turno del empleado en la misma fecha para evitar una restricción.
6. Guarda antes de exportar o distribuir el horario.

El horario planificado no es una marcación de asistencia ni una confirmación
de trabajo realizado. Cambiarlo tampoco reemplaza automáticamente una actividad
operativa ya generada.

Consulta [Asistencia](/ayuda/personal-asistencia),
[Responsabilidades](/ayuda/operaciones-responsabilidades) y
[Usuarios y permisos](/ayuda/admin-accesos).
