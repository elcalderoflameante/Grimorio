import { useCallback, useEffect, useRef, useState } from 'react';
import { App as AntApp, Table, Button, Space, Popconfirm, Drawer, Switch, Tag, Input, Grid, Descriptions, Tooltip } from 'antd';
import { PlusOutlined, DeleteOutlined, TeamOutlined, CalendarOutlined, EyeOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { employeeApi } from '../../services/api';
import { useAuth } from '../../context/useAuth';
import { EmployeeWorkRoleAssignment, EmployeeAvailabilityForm } from '../Scheduling';
import { type EmployeeDto } from '../../types';
import '../Personal/Personal.css';

interface EmployeeListProps {
  onViewEmployee?: (employeeId: string) => void;
  onCreateEmployee?: () => void;
}

export default function EmployeeList({ onViewEmployee, onCreateEmployee }: EmployeeListProps) {
  const screens = Grid.useBreakpoint();
  const { message } = AntApp.useApp();

  const [employees, setEmployees] = useState<EmployeeDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [pagination, setPagination] = useState({ pageNumber: 1, pageSize: 10, total: 0 });
  const { hasPermission } = useAuth();
  const [rolesDrawerVisible, setRolesDrawerVisible] = useState(false);
  const [availabilityDrawerVisible, setAvailabilityDrawerVisible] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeDto | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [search, setSearch] = useState('');
  const requestVersion = useRef(0);

  // Cargar empleados
  const loadEmployees = useCallback(async (pageNumber = 1, pageSize = 10) => {
    const version = ++requestVersion.current;
    setLoading(true);
    try {
      const response = await employeeApi.getPage(pageNumber, pageSize, !showInactive, search);
      const data = response.data;
      if (version !== requestVersion.current) return;
      
      setEmployees(data.items);
      setPagination({
        pageNumber: data.pageNumber,
        pageSize: data.pageSize,
        total: data.totalCount,
      });
    } catch (error) {
      if (version !== requestVersion.current) return;
      message.error('Error al cargar empleados');
      console.error('Error al cargar empleados:', error);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [showInactive, search, message]);

  useEffect(() => {
    const timer = setTimeout(() => void loadEmployees(), 250);
    return () => { clearTimeout(timer); requestVersion.current++; };
  }, [loadEmployees]);

  // Eliminar
  const handleDelete = async (id: string) => {
    try {
      await employeeApi.delete(id);
      message.success('Empleado eliminado');
      loadEmployees();
    } catch {
      message.error('Error al eliminar');
    }
  };

  // Columnas de la tabla
  const columns: ColumnsType<EmployeeDto> = [
    {
      title: 'Nombre',
      key: 'name',
      render: (_, record) => <div><span className="personal-name">{record.firstName} {record.lastName}</span><span className="personal-meta">{record.email}</span></div>,
    },
    {
      title: 'Posición',
      dataIndex: 'positionName',
      key: 'positionName',
      width: 125, responsive: ['lg'],
    },
    {
      title: 'Usuario vinculado', dataIndex: 'userEmail', key: 'userEmail',
      width: 180, responsive: ['lg'],
      render: (email: string | null | undefined, employee) => email ? <Space orientation="vertical" size={2}>
        <span>{email}</span><Tag color={employee.userIsActive ? 'success' : 'default'}>{employee.userIsActive ? 'Acceso activo' : 'Acceso inactivo'}</Tag>
      </Space> : 'Sin usuario',
    },
    {
      title: 'Activo',
      dataIndex: 'isActive',
      key: 'isActive',
      width: 94, responsive: ['lg'],
      render: (isActive: boolean) => <Tag color={isActive ? 'success' : 'default'}>{isActive ? 'Activo' : 'Inactivo'}</Tag>,
    },
    {
      title: 'Cédula',
      dataIndex: 'identificationNumber',
      key: 'identificationNumber',
      width: 108, responsive: ['lg'],
    },
    {
      title: 'Acciones',
      key: 'actions',
      width: 148, fixed: 'right',
      render: (_, record) => (
        <div className="personal-actions">
          {onViewEmployee && (
            <Tooltip title="Ver empleado"><Button aria-label={`Ver empleado ${record.firstName} ${record.lastName}`}
              icon={<EyeOutlined />}
              onClick={() => onViewEmployee(record.id)}
              title="Ver"
            /></Tooltip>
          )}
          <Button
            aria-label={`Roles de ${record.firstName} ${record.lastName}`}
            icon={<TeamOutlined />}
            title="Asignar Roles"
            onClick={() => {
              setSelectedEmployee(record);
              setRolesDrawerVisible(true);
            }}
          />
          <Button
            aria-label={`Disponibilidad de ${record.firstName} ${record.lastName}`}
            icon={<CalendarOutlined />}
            title="Disponibilidad"
            onClick={() => {
              setSelectedEmployee(record);
              setAvailabilityDrawerVisible(true);
            }}
          />
          {hasPermission('RRHH.Employees.Delete') && (
            <Popconfirm
              title="¿Eliminar empleado?"
              description="El usuario vinculado tambien se inactivara. Se conserva el historial."
              onConfirm={() => handleDelete(record.id)}
              okText="Sí"
              cancelText="No"
            >
              <Tooltip title="Eliminar empleado"><Button aria-label={`Eliminar empleado ${record.firstName} ${record.lastName}`} icon={<DeleteOutlined />} danger /></Tooltip>
            </Popconfirm>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="personal-toolbar">
        {hasPermission('RRHH.Employees.Create') && (
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              onCreateEmployee?.();
            }}
          >
            Nuevo Empleado
          </Button>
        )}
        <Input.Search aria-label="Buscar empleados" placeholder="Nombre, cedula o correo" maxLength={150} allowClear value={search} onChange={event => setSearch(event.target.value)} />
        <label>
          <Switch
            aria-label="Mostrar inactivos"
            checked={showInactive}
            onChange={setShowInactive}
          />{' '}
          Mostrar inactivos
        </label>
      </div>

      <Table
        className="personal-table" size="small" tableLayout="fixed" scroll={screens.lg ? { x: 900 } : undefined}
        expandable={screens.lg ? undefined : { columnWidth: 28, expandedRowRender: employee => <Descriptions size="small" column={1} items={[
          { key: 'id', label: 'Cedula', children: employee.identificationNumber },
          { key: 'position', label: 'Posicion', children: employee.positionName },
          { key: 'user', label: 'Usuario vinculado', children: employee.userEmail || 'Sin usuario' },
          { key: 'access', label: 'Acceso', children: employee.userEmail ? employee.userIsActive ? 'Activo' : 'Inactivo' : '-' },
          { key: 'active', label: 'Empleado', children: employee.isActive ? 'Activo' : 'Inactivo' },
        ]} /> }}
        columns={columns}
        dataSource={employees}
        loading={loading}
        rowKey="id"
        pagination={{
          current: pagination.pageNumber,
          pageSize: pagination.pageSize,
          total: pagination.total,
          showSizeChanger: true,
          pageSizeOptions: ['10', '20', '50'],
          onChange: (page, size) => loadEmployees(page, size),
        }}
      />

      {/* Drawer para asignar roles */}
      <Drawer
        rootClassName="personal-drawer"
        title="Asignar Roles"
        placement="right"
        size="large"
        onClose={() => setRolesDrawerVisible(false)}
        open={rolesDrawerVisible}
      >
        {selectedEmployee && (
          <EmployeeWorkRoleAssignment
            employee={selectedEmployee}
            onClose={() => setRolesDrawerVisible(false)}
          />
        )}
      </Drawer>

      {/* Drawer para disponibilidad */}
      <Drawer
        rootClassName="personal-drawer"
        title="Disponibilidad"
        placement="right"
        size="large"
        onClose={() => setAvailabilityDrawerVisible(false)}
        open={availabilityDrawerVisible}
      >
        {selectedEmployee && (
          <EmployeeAvailabilityForm
            employee={selectedEmployee}
            onClose={() => setAvailabilityDrawerVisible(false)}
          />
        )}
      </Drawer>
    </div>
  );
}
