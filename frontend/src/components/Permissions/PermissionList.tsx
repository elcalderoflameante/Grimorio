import { useEffect, useState } from 'react';
import { App as AntApp, Table, Button, Modal, Form, Input, Switch, Popconfirm, Tag, Tooltip, Descriptions, Grid } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { permissionApi } from '../../services/api';
import type { PermissionDto, CreatePermissionDto, UpdatePermissionDto } from '../../types';
import { formatError } from '../../utils/errorHandler';
import { useAuth } from '../../context/useAuth';
import { PERMISSIONS } from '../../constants/permissions';
import '../Administration/Administration.css';

interface PermissionFormValues {
  code: string;
  description: string;
  isActive?: boolean;
}

export default function PermissionList() {
  const screens = Grid.useBreakpoint();
  const { message } = AntApp.useApp();

  const { hasPermission } = useAuth();
  const [permissions, setPermissions] = useState<PermissionDto[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form] = Form.useForm<PermissionFormValues>();
  const canManage = hasPermission(PERMISSIONS.admin.permissionsManage);

  const loadPermissions = async () => {
    setLoading(true);
    try {
      const response = await permissionApi.getAll();
      setPermissions(Array.isArray(response.data) ? response.data : []);
    } catch (error) {
      message.error(formatError(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPermissions();
  }, []);

  const handleSave = async (values: PermissionFormValues) => {
    try {
      if (editingId) {
        const updateData: UpdatePermissionDto = {
          description: values.description,
          isActive: values.isActive ?? true,
        };
        await permissionApi.update(editingId, updateData);
        message.success('Permiso actualizado');
      } else {
        const createData: CreatePermissionDto = {
          code: values.code,
          description: values.description,
        };
        await permissionApi.create(createData);
        message.success('Permiso creado');
      }

      setModalVisible(false);
      form.resetFields();
      setEditingId(null);
      loadPermissions();
    } catch (error: unknown) {
      message.error(formatError(error));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await permissionApi.delete(id);
      message.success('Permiso eliminado');
      loadPermissions();
    } catch (error) {
      message.error(formatError(error));
    }
  };

  const handleEdit = (permission: PermissionDto) => {
    setEditingId(permission.id);
    form.setFieldsValue({
      code: permission.code,
      description: permission.description,
      isActive: permission.isActive,
    });
    setModalVisible(true);
  };

  const columns: ColumnsType<PermissionDto> = [
    { title: 'Código', dataIndex: 'code', key: 'code', width: screens.lg ? 250 : undefined, className: 'admin-name' },
    { title: 'Descripción', dataIndex: 'description', key: 'description', responsive: ['lg'] },
    {
      title: 'Activo',
      dataIndex: 'isActive',
      key: 'isActive',
      width: 94, responsive: ['lg'],
      render: (isActive: boolean) => <Tag color={isActive ? 'success' : 'default'}>{isActive ? 'Activo' : 'Inactivo'}</Tag>,
    },
    {
      title: 'Acciones',
      key: 'actions',
      width: 88, fixed: 'right',
      render: (_, record) => (
        <div className="admin-actions">
          {canManage && <Tooltip title="Editar permiso"><Button aria-label={`Editar permiso ${record.code}`} icon={<EditOutlined />} onClick={() => handleEdit(record)} /></Tooltip>}
          {canManage && <Popconfirm
            title="¿Eliminar permiso?"
            onConfirm={() => handleDelete(record.id)}
            okText="Sí"
            cancelText="No"
          >
            <Tooltip title="Eliminar permiso"><Button aria-label={`Eliminar permiso ${record.code}`} icon={<DeleteOutlined />} danger /></Tooltip>
          </Popconfirm>}
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="admin-toolbar">
        {canManage && <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => {
            setEditingId(null);
            form.resetFields();
            setModalVisible(true);
          }}
        >
          Nuevo Permiso
        </Button>}
        <Input.Search aria-label="Buscar permisos" placeholder="Codigo o descripcion" allowClear value={search}
          onChange={event => { setSearch(event.target.value); setPage(1); }} />
      </div>

      <Table
        className="admin-table" size="small" tableLayout="fixed" scroll={screens.lg ? { x: 700 } : undefined}
        expandable={screens.lg ? undefined : { columnWidth: 28, expandedRowRender: record => <Descriptions size="small" column={1} items={[
          { key: 'description', label: 'Descripcion', children: record.description || '-' },
          { key: 'active', label: 'Estado', children: record.isActive ? 'Activo' : 'Inactivo' },
        ]} /> }}
        columns={columns}
        dataSource={permissions.filter(permission => `${permission.code} ${permission.description ?? ''}`.toLocaleLowerCase('es').includes(search.trim().toLocaleLowerCase('es')))}
        loading={loading}
        rowKey="id"
        pagination={{ current: page, onChange: setPage, defaultPageSize: 15, showSizeChanger: true, pageSizeOptions: ['15', '30', '60'] }}
      />

      <Modal
        className="admin-modal"
        title={editingId ? 'Editar Permiso' : 'Nuevo Permiso'}
        open={modalVisible}
        onOk={() => form.submit()}
        onCancel={() => setModalVisible(false)}
      >
        <Form form={form} layout="vertical" onFinish={handleSave}>
          <Form.Item
            label="Código"
            name="code"
            rules={[{ required: true, message: 'El código es requerido' }]}
          >
            <Input disabled={!!editingId} placeholder="ej: Admin.Users.Update" />
          </Form.Item>

          <Form.Item
            label="Descripción"
            name="description"
            rules={[{ required: true, message: 'La descripción es requerida' }]}
          >
            <Input.TextArea rows={3} />
          </Form.Item>

          {editingId && (
            <Form.Item label="Activo" name="isActive" valuePropName="checked">
              <Switch />
            </Form.Item>
          )}
        </Form>
      </Modal>
    </div>
  );
}
