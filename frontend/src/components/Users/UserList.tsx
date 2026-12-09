import { useEffect, useRef, useState } from 'react';
import { App as AntApp, Table, Button, Space, Modal, Form, Input, Switch, Select, Popconfirm, Tag, Tooltip, Alert } from 'antd';
import { KeyOutlined, UserAddOutlined, EditOutlined, DeleteOutlined, TeamOutlined, NumberOutlined, ReloadOutlined, CopyOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { userApi, roleApi } from '../../services/api';
import type { UserDto, RoleDto, CreateUserDto, UpdateUserDto, UserEmployeeOptionDto } from '../../types';
import { formatError } from '../../utils/errorHandler';
import { useAuth } from '../../context/useAuth';
import { PERMISSIONS } from '../../constants/permissions';
interface UserFormValues {
  employeeId?: string | null;
  firstName: string;
  lastName: string;
  email: string;
  password?: string;
  isActive?: boolean;
}

interface AssignFormValues {
  roleIds: string[];
}

interface KdsPinFormValues {
  pin?: string;
}

export default function UserList() {
  const { message } = AntApp.useApp();

  const { hasPermission, user, userRoles } = useAuth();
  const [resetUser, setResetUser] = useState<UserDto | null>(null);
  const [resetting, setResetting] = useState(false);
  const resetInFlight = useRef(false);
  const [resetDone, setResetDone] = useState(false);
  const [resetForm] = Form.useForm<{ temporaryPassword: string }>();
  const canResetPassword = userRoles.includes('Administrador');

  const generateTemporaryPassword = () => {
    const bytes = crypto.getRandomValues(new Uint8Array(18));
    resetForm.setFieldsValue({ temporaryPassword: btoa(String.fromCharCode(...bytes)) });
  };
  const closeReset = () => {
    if (resetInFlight.current) return;
    setResetUser(null);
    setResetDone(false);
    resetForm.resetFields();
  };
  const resetPassword = async () => {
    if (!resetUser || resetInFlight.current) return;
    if (resetDone) { closeReset(); return; }
    resetInFlight.current = true;
    setResetting(true);
    try {
      const values = await resetForm.validateFields();
      await userApi.resetPassword(resetUser.id, values.temporaryPassword);
      setResetDone(true);
    } catch (error) {
      if (!(error && typeof error === 'object' && 'errorFields' in error)) message.error(formatError(error));
    } finally { resetInFlight.current = false; setResetting(false); }
  };
  const [users, setUsers] = useState<UserDto[]>([]);
  const [showInactive, setShowInactive] = useState(false);
  const [page, setPage] = useState(1);
  const [roles, setRoles] = useState<RoleDto[]>([]);
  const [employees, setEmployees] = useState<UserEmployeeOptionDto[]>([]);
  const [employeesLoading, setEmployeesLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const saveInFlight = useRef(false);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [assignModalVisible, setAssignModalVisible] = useState(false);
  const [kdsPinModalVisible, setKdsPinModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [assigningUserId, setAssigningUserId] = useState<string | null>(null);
  const [kdsPinUser, setKdsPinUser] = useState<UserDto | null>(null);
  const [form] = Form.useForm<UserFormValues>();
  const selectedEmployeeId = Form.useWatch('employeeId', form);
  const [assignForm] = Form.useForm<AssignFormValues>();
  const [kdsPinForm] = Form.useForm<KdsPinFormValues>();
  const canCreate = hasPermission(PERMISSIONS.admin.usersCreate);
  const canUpdate = hasPermission(PERMISSIONS.admin.usersUpdate);
  const canDelete = hasPermission(PERMISSIONS.admin.usersDelete);

  const loadUsers = async () => {
    setLoading(true);
    try {
      const response = await userApi.getAll();
      setUsers(Array.isArray(response.data) ? response.data : []);
    } catch (error) {
      message.error(formatError(error));
    } finally {
      setLoading(false);
    }
  };

  const loadRoles = async () => {
    try {
      const response = await roleApi.getAll();
      setRoles(Array.isArray(response.data) ? response.data : []);
    } catch (error) {
      message.error(formatError(error));
    }
  };

  useEffect(() => {
    loadUsers();
    loadRoles();
  }, []);

  useEffect(() => {
    if (!modalVisible) return;
    let active = true;
    setEmployeesLoading(true);
    userApi.getEmployeeOptions().then(response => {
      if (active) setEmployees(response.data);
    }).catch(error => { if (active) message.error(formatError(error)); })
      .finally(() => { if (active) setEmployeesLoading(false); });
    return () => { active = false; };
  }, [modalVisible, message]);

  const handleSave = async (values: UserFormValues) => {
    if (saveInFlight.current) return;
    saveInFlight.current = true;
    setSaving(true);
    try {
      if (editingId) {
        const updateData: UpdateUserDto = {
          employeeId: values.employeeId ?? null,
          firstName: values.firstName,
          lastName: values.lastName,
          isActive: values.isActive ?? true,
        };
        await userApi.update(editingId, updateData);
        message.success('Usuario actualizado');
      } else {
        const createData: CreateUserDto = {
          employeeId: values.employeeId ?? null,
          firstName: values.firstName,
          lastName: values.lastName,
          email: values.email,
          password: values.password || '',
        };
        await userApi.create(createData);
        message.success('Usuario creado');
      }

      setModalVisible(false);
      form.resetFields();
      setEditingId(null);
      loadUsers();
    } catch (error: unknown) {
      message.error(formatError(error));
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  };

  const handleAssignRoles = async (values: AssignFormValues) => {
    if (!assigningUserId) return;
    
    try {
      console.log('Asignando roles:', { userId: assigningUserId, roleIds: values.roleIds });
      await userApi.assignRoles(assigningUserId, values.roleIds);
      message.success('Roles asignados');
      setAssignModalVisible(false);
      assignForm.resetFields();
      setAssigningUserId(null);
      loadUsers();
    } catch (error: unknown) {
      console.error('Error al asignar roles:', error);
      message.error(formatError(error));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await userApi.delete(id);
      message.success('Usuario eliminado');
      loadUsers();
    } catch (error) {
      message.error(formatError(error));
    }
  };

  const handleSetKdsPin = async (values: KdsPinFormValues) => {
    if (!kdsPinUser) return;

    try {
      await userApi.setKdsPin(kdsPinUser.id, values.pin?.trim());
      message.success(values.pin ? 'PIN de acceso actualizado' : 'PIN de acceso eliminado');
      setKdsPinModalVisible(false);
      setKdsPinUser(null);
      kdsPinForm.resetFields();
      loadUsers();
    } catch (error) {
      message.error(formatError(error));
    }
  };

  const handleOpenKdsPin = (user: UserDto) => {
    setKdsPinUser(user);
    kdsPinForm.resetFields();
    setKdsPinModalVisible(true);
  };

  const handleEdit = (user: UserDto) => {
    setEditingId(user.id);
    form.resetFields();
    form.setFieldsValue({
      employeeId: user.employeeId ?? null,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      isActive: user.isActive,
    });
    setModalVisible(true);
  };

  const handleOpenAssign = (user: UserDto) => {
    setAssigningUserId(user.id);
    // Usar roleDetails si está disponible, sino roles vacíos
    const roleIds = user.roleDetails ? user.roleDetails.map(r => r.roleId) : [];
    assignForm.setFieldsValue({
      roleIds: roleIds,
    });
    setAssignModalVisible(true);
  };

  const columns: ColumnsType<UserDto> = [
    {
      title: 'Empleado vinculado', key: 'employee',
      render: (_, record) => record.employeeName || (record.employeeId ? 'Empleado inactivo/eliminado' : 'Sin vínculo'),
    },
    {
      title: 'Nombre',
      key: 'name',
      render: (_, record) => `${record.firstName} ${record.lastName}`,
    },
    {
      title: 'Email',
      dataIndex: 'email',
      key: 'email',
    },
    {
      title: 'Roles',
      key: 'roles',
      render: (_, record) => (
        record.roles && record.roles.length > 0 ? (
          record.roles.map(r => <Tag key={r}>{r}</Tag>)
        ) : (
          <span style={{ color: '#ccc' }}>Sin roles</span>
        )
      ),
    },
    {
      title: 'PIN de acceso',
      dataIndex: 'hasKdsPin',
      key: 'hasKdsPin',
      render: (hasKdsPin: boolean) => (
        hasKdsPin ? <Tag color="green">Configurado</Tag> : <Tag>Sin PIN</Tag>
      ),
    },
    {
      title: 'Activo',
      dataIndex: 'isActive',
      key: 'isActive',
      render: (isActive: boolean) => (isActive ? '✓' : '✗'),
    },
    {
      title: 'Acciones',
      key: 'actions',
      render: (_, record) => (
        <Space>
          {canUpdate && <Tooltip title="Editar usuario" trigger={['hover', 'focus']}><Button aria-label="Editar usuario" icon={<EditOutlined />} onClick={() => handleEdit(record)} /></Tooltip>}
          {canUpdate && <Tooltip title="Asignar roles" trigger={['hover', 'focus']}><Button aria-label="Asignar roles" icon={<TeamOutlined />} onClick={() => handleOpenAssign(record)} /></Tooltip>}
          {canUpdate && <Tooltip title="Configurar PIN de acceso" trigger={['hover', 'focus']}><Button aria-label="Configurar PIN de acceso" icon={<NumberOutlined />} onClick={() => handleOpenKdsPin(record)} /></Tooltip>}
          {canResetPassword && record.id !== user?.userId && <Tooltip title="Restablecer contraseña" trigger={['hover', 'focus']}><Button icon={<KeyOutlined />} aria-label="Restablecer contraseña" onClick={() => {
            setResetUser(record);
            setResetDone(false);
            generateTemporaryPassword();
          }} /></Tooltip>}
          {canDelete && <Popconfirm
            title="¿Eliminar usuario?"
            onConfirm={() => handleDelete(record.id)}
            okText="Sí"
            cancelText="No"
          >
            <Tooltip title="Eliminar usuario" trigger={['hover', 'focus']}><Button aria-label="Eliminar usuario" icon={<DeleteOutlined />} danger /></Tooltip>
          </Popconfirm>}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <Modal title={`Restablecer contrasena${resetUser ? ` - ${resetUser.firstName} ${resetUser.lastName}` : ''}`}
        open={!!resetUser} onCancel={closeReset} onOk={resetPassword} confirmLoading={resetting}
        closable={!resetting} keyboard={!resetting} maskClosable={!resetting} okText={resetDone ? 'Cerrar' : 'Restablecer'}
        cancelButtonProps={{ style: resetDone ? { display: 'none' } : undefined }} width={520}>
        <Alert style={{ marginBottom: 16 }} type={resetDone ? 'success' : 'warning'} showIcon
          title={resetDone ? 'Contrasena restablecida' : 'Se cerraran las sesiones anteriores'}
          description="Entrega la contrasena temporal al usuario por un medio privado. Debera cambiarla al ingresar en la web antes de volver a usar las apps o el PIN." />
        <Form form={resetForm} layout="vertical">
          <Form.Item name="temporaryPassword" label="Contrasena temporal" rules={[{ required: true }, { min: 8, message: 'Minimo 8 caracteres' }, { max: 72 }]}>
            <Input.Password disabled={resetting} readOnly={resetDone} autoComplete="new-password" />
          </Form.Item>
          <Space>
            {!resetDone && <Tooltip title="Generar otra contrasena"><Button icon={<ReloadOutlined />} disabled={resetting} onClick={generateTemporaryPassword} /></Tooltip>}
            <Tooltip title="Copiar contrasena temporal"><Button icon={<CopyOutlined />} onClick={async () => {
              try { await navigator.clipboard.writeText(resetForm.getFieldValue('temporaryPassword')); message.success('Copiada'); }
              catch { message.error('No se pudo copiar. Usa el campo de contrasena para copiarla manualmente.'); }
            }} /></Tooltip>
          </Space>
        </Form>
      </Modal>
      <div style={{ marginBottom: 16, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16 }}>
        {canCreate && <Button
          type="primary"
          icon={<UserAddOutlined />}
          onClick={() => {
            setEditingId(null);
            form.resetFields();
            setModalVisible(true);
          }}
        >
          Nuevo Usuario
        </Button>}
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <Switch aria-label="Mostrar inactivos" checked={showInactive} onChange={checked => {
            setShowInactive(checked);
            setPage(1);
          }} />
          Mostrar inactivos
        </label>
      </div>

      <Table
        columns={columns}
        dataSource={showInactive ? users : users.filter(user => user.isActive)}
        loading={loading}
        rowKey="id"
        scroll={{ x: 1100 }}
        pagination={{ current: page, onChange: setPage, defaultPageSize: 10, showSizeChanger: true, pageSizeOptions: ['10', '20', '50'] }}
      />

      <Modal
        title={editingId ? 'Editar Usuario' : 'Nuevo Usuario'}
        open={modalVisible}
        onOk={() => form.submit()}
        onCancel={() => { if (!saving) setModalVisible(false); }}
        confirmLoading={saving}
        okText="Guardar"
        cancelText="Cancelar"
        closable={!saving}
        maskClosable={!saving}
        keyboard={!saving}
      >
        <Form form={form} layout="vertical" onFinish={handleSave}>
          <Form.Item label="Empleado vinculado" name="employeeId">
            <Select allowClear showSearch loading={employeesLoading} optionFilterProp="label"
              placeholder="Sin empleado vinculado"
              options={[
                ...employees.filter(employee => employee.id === selectedEmployeeId
                  || (employee.isActive && (!employee.linkedUserId || employee.linkedUserId === editingId)))
                  .map(employee => ({ value: employee.id,
                    label: `${employee.firstName} ${employee.lastName} - ${employee.identificationNumber}${employee.isActive ? '' : ' (inactivo)'}`,
                    disabled: !employee.isActive,
                  })),
                ...(selectedEmployeeId && !employees.some(employee => employee.id === selectedEmployeeId)
                  ? [{ value: selectedEmployeeId, label: users.find(user => user.id === editingId)?.employeeName ?? 'Empleado inactivo/eliminado', disabled: true }]
                  : []),
              ]}
              onChange={id => {
                if (editingId || !id) return;
                const employee = employees.find(item => item.id === id);
                if (employee) form.setFieldsValue({ firstName: employee.firstName, lastName: employee.lastName, email: employee.email });
              }}
            />
          </Form.Item>
          <Form.Item
            label="Nombre"
            name="firstName"
            rules={[{ required: true }]}
          >
            <Input />
          </Form.Item>

          <Form.Item
            label="Apellido"
            name="lastName"
            rules={[{ required: true }]}
          >
            <Input />
          </Form.Item>

          <Form.Item
            label="Email"
            name="email"
            rules={[{ required: true, type: 'email' }]}
          >
            <Input disabled={!!editingId} />
          </Form.Item>

          {!editingId && (
            <Form.Item
              label="Contraseña"
              name="password"
              rules={[{ required: true }]}
            >
              <Input.Password />
            </Form.Item>
          )}

          {editingId && (
            <Form.Item label="Activo" name="isActive" valuePropName="checked">
              <Switch />
            </Form.Item>
          )}
        </Form>
      </Modal>

      <Modal
        title={`PIN de acceso${kdsPinUser ? ` - ${kdsPinUser.firstName} ${kdsPinUser.lastName}` : ''}`}
        open={kdsPinModalVisible}
        onOk={() => kdsPinForm.submit()}
        onCancel={() => {
          setKdsPinModalVisible(false);
          setKdsPinUser(null);
          kdsPinForm.resetFields();
        }}
        footer={[
          <Button
            key="clear"
            danger
            disabled={!kdsPinUser?.hasKdsPin}
            onClick={() => handleSetKdsPin({ pin: undefined })}
          >
            Quitar PIN
          </Button>,
          <Button
            key="cancel"
            onClick={() => {
              setKdsPinModalVisible(false);
              setKdsPinUser(null);
              kdsPinForm.resetFields();
            }}
          >
            Cancelar
          </Button>,
          <Button key="save" type="primary" onClick={() => kdsPinForm.submit()}>
            Guardar
          </Button>,
        ]}
      >
        <Form form={kdsPinForm} layout="vertical" onFinish={handleSetKdsPin}>
          <Form.Item
            label="PIN de 4 dígitos"
            name="pin"
            rules={[
              { required: true, message: 'Ingresa un PIN de 4 dígitos' },
              { pattern: /^\d{4}$/, message: 'El PIN debe tener exactamente 4 dígitos' },
            ]}
          >
            <Input.Password maxLength={4} inputMode="numeric" placeholder="0000" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="Asignar Roles"
        open={assignModalVisible}
        onOk={() => assignForm.submit()}
        onCancel={() => {
          setAssignModalVisible(false);
          setAssigningUserId(null);
          assignForm.resetFields();
        }}
      >
        <Form form={assignForm} layout="vertical" onFinish={handleAssignRoles}>
          <Form.Item
            label="Roles"
            name="roleIds"
            rules={[{ required: true, message: 'Selecciona al menos un rol' }]}
          >
            <Select
              mode="multiple"
              placeholder="Selecciona roles"
              showSearch
              optionFilterProp="label"
              options={roles.map(r => ({
                label: r.name,
                value: r.id,
              }))}
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
