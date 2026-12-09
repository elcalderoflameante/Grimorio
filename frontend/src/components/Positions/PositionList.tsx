import { useEffect, useState } from 'react';
import { App as AntApp, Table, Button, Modal, Form, Input, Switch, Popconfirm, Grid, Descriptions, Tag, Tooltip } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { positionApi } from '../../services/api';
import type { PositionDto, CreatePositionDto, UpdatePositionDto } from '../../types';
import { formatError } from '../../utils/errorHandler';
import '../Personal/Personal.css';

interface PositionFormValues {
  name: string;
  description: string;
  isActive?: boolean;
}

const extractPositionItems = (value: unknown): PositionDto[] => {
  if (Array.isArray(value)) {
    return value as PositionDto[];
  }

  if (value && typeof value === 'object') {
    const items = (value as { items?: unknown }).items;
    if (Array.isArray(items)) {
      return items as PositionDto[];
    }
  }

  return [];
};

export default function PositionList() {
  const screens = Grid.useBreakpoint();
  const { message } = AntApp.useApp();

  const [positions, setPositions] = useState<PositionDto[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form] = Form.useForm<PositionFormValues>();

  // Cargar posiciones
  const loadPositions = async () => {
    setLoading(true);
    try {
      const response = await positionApi.getAll();
      setPositions(extractPositionItems(response.data));
    } catch (error) {
      message.error(formatError(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPositions();
  }, []);

  // Crear o actualizar
  const handleSave = async (values: PositionFormValues) => {
    try {
      if (editingId) {
        const updateData: UpdatePositionDto = {
          name: values.name,
          description: values.description,
          isActive: values.isActive ?? true,
        };
        await positionApi.update(editingId, updateData);
        message.success('Posición actualizada');
      } else {
        const createData: CreatePositionDto = {
          name: values.name,
          description: values.description,
        };
        await positionApi.create(createData);
        message.success('Posición creada');
      }

      setModalVisible(false);
      form.resetFields();
      setEditingId(null);
      loadPositions();
    } catch (error: unknown) {
      message.error(formatError(error));
    }
  };

  // Eliminar
  const handleDelete = async (id: string) => {
    try {
      await positionApi.delete(id);
      message.success('Posición eliminada');
      loadPositions();
    } catch (error) {
      message.error(formatError(error));
    }
  };

  // Editar
  const handleEdit = (position: PositionDto) => {
    setEditingId(position.id);
    form.setFieldsValue({
      name: position.name,
      description: position.description,
      isActive: position.isActive,
    });
    setModalVisible(true);
  };

  // Columnas de la tabla
  const columns: ColumnsType<PositionDto> = [
    {
      title: 'Nombre',
      dataIndex: 'name',
      key: 'name',
      className: 'personal-name',
    },
    {
      title: 'Descripción',
      dataIndex: 'description',
      key: 'description',
      responsive: ['lg'],
    },
    {
      title: 'Activa',
      dataIndex: 'isActive',
      key: 'isActive',
      width: 94, responsive: ['lg'],
      render: (isActive: boolean) => <Tag color={isActive ? 'success' : 'default'}>{isActive ? 'Activa' : 'Inactiva'}</Tag>,
    },
    {
      title: 'Acciones',
      key: 'actions',
      width: 112, fixed: 'right',
      render: (_, record) => (
        <div className="personal-actions">
          <Tooltip title="Editar posicion"><Button aria-label={`Editar posicion ${record.name}`}
            icon={<EditOutlined />}
            onClick={() => handleEdit(record)}
          /></Tooltip>
          <Popconfirm
            title="¿Eliminar posición?"
            onConfirm={() => handleDelete(record.id)}
            okText="Sí"
            cancelText="No"
          >
            <Tooltip title="Eliminar posicion"><Button aria-label={`Eliminar posicion ${record.name}`} icon={<DeleteOutlined />} danger /></Tooltip>
          </Popconfirm>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="personal-toolbar">
        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => {
            setEditingId(null);
            form.resetFields();
            setModalVisible(true);
          }}
        >
          Nueva Posición
        </Button>
        <Input.Search aria-label="Buscar posiciones" placeholder="Nombre o descripcion" value={search} allowClear
          onChange={event => { setSearch(event.target.value); setPage(1); }} />
      </div>

      <Table
        className="personal-table" size="small" tableLayout="fixed"
        expandable={screens.lg ? undefined : { columnWidth: 28, expandedRowRender: position => <Descriptions size="small" column={1} items={[
          { key: 'description', label: 'Descripcion', children: position.description },
          { key: 'active', label: 'Estado', children: position.isActive ? 'Activa' : 'Inactiva' },
        ]} /> }}
        columns={columns}
        dataSource={positions.filter(position => `${position.name} ${position.description}`.toLocaleLowerCase('es').includes(search.trim().toLocaleLowerCase('es')))}
        loading={loading}
        rowKey="id"
        pagination={{ current: page, onChange: setPage, defaultPageSize: 10, showSizeChanger: true, pageSizeOptions: ['10', '20', '50'] }}
      />

      {/* Modal crear/editar */}
      <Modal
        className="personal-modal"
        title={editingId ? 'Editar Posición' : 'Nueva Posición'}
        open={modalVisible}
        onOk={() => form.submit()}
        onCancel={() => setModalVisible(false)}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={handleSave}
        >
          <Form.Item
            label="Nombre"
            name="name"
            rules={[{ required: true, message: 'El nombre es requerido' }]}
          >
            <Input placeholder="ej: Mesero, Chef, Barista" />
          </Form.Item>

          <Form.Item
            label="Descripción"
            name="description"
            rules={[{ required: true, message: 'La descripción es requerida' }]}
          >
            <Input.TextArea rows={3} placeholder="Descripción del puesto" />
          </Form.Item>

          {editingId && (
            <Form.Item
              label="Activa"
              name="isActive"
              valuePropName="checked"
            >
              <Switch />
            </Form.Item>
          )}
        </Form>
      </Modal>
    </div>
  );
}
