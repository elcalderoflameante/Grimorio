import { useEffect, useState } from 'react';
import { App as AntApp, Table, Button, Modal, Form, Input, Switch, Popconfirm, Typography, Tag, Tooltip } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons';
import { inventoryApi } from '../../services/api';
import type { WarehouseDto } from '../../types';
import { formatError } from '../../utils/errorHandler';
import { useAuth } from '../../context/useAuth';
import { PERMISSIONS } from '../../constants/permissions';
import { normalizeInventorySearch } from '../../utils/inventoryPresentation';
import './InventoryTables.css';

const { Title } = Typography;

export default function WarehousesList() {
  const { message } = AntApp.useApp();

  const { hasPermission } = useAuth();
  const [warehouses, setWarehouses] = useState<WarehouseDto[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<WarehouseDto | null>(null);
  const [form] = Form.useForm();
  const canManage = hasPermission(PERMISSIONS.inventory.configManage);

  const load = async () => {
    setLoading(true);
    try {
      const res = await inventoryApi.getWarehouses();
      setWarehouses(res.data);
    } catch (e) {
      message.error(formatError(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const openModal = (w?: WarehouseDto) => {
    setEditing(w ?? null);
    form.setFieldsValue(w ?? { name: '', description: '', location: '', isActive: true });
    setModal(true);
  };

  const save = async () => {
    const values = await form.validateFields();
    setSaving(true);
    try {
      if (editing) {
        await inventoryApi.updateWarehouse(editing.id, { ...editing, ...values });
      } else {
        await inventoryApi.createWarehouse(values);
      }
      message.success('Guardado');
      setModal(false);
      load();
    } catch (e) {
      message.error(formatError(e));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await inventoryApi.deleteWarehouse(id);
      message.success('Eliminado');
      load();
    } catch (e) {
      message.error(formatError(e));
    }
  };

  return (
    <div>
      <div className="inventory-toolbar">
        <Title level={5} style={{ margin: 0 }}>Bodegas</Title>
        {canManage && <Button type="primary" icon={<PlusOutlined />} onClick={() => openModal()}>
          Nueva bodega
        </Button>}
      </div>
      <div className="inventory-filters"><Input.Search aria-label="Buscar bodegas" placeholder="Nombre, descripcion o ubicacion" value={search} allowClear onChange={e => { setSearch(e.target.value); setPage(1); }} /></div>

      <Table
        className="inventory-table" tableLayout="fixed"
        dataSource={warehouses.filter(warehouse => normalizeInventorySearch(`${warehouse.name} ${warehouse.description ?? ''} ${warehouse.location ?? ''}`).includes(normalizeInventorySearch(search)))}
        rowKey="id"
        loading={loading}
        size="small"
        pagination={{ current: page, onChange: setPage, defaultPageSize: 10, showSizeChanger: true, pageSizeOptions: ['10', '20', '50'] }}
        columns={[
          { title: 'Bodega', key: 'name', render: (_: unknown, warehouse: WarehouseDto) => <div><strong>{warehouse.name}</strong><span className="inventory-detail">{warehouse.description}</span><span className="inventory-detail">{warehouse.location}</span></div> },
          {
            title: 'Estado', dataIndex: 'isActive', key: 'isActive',
            width: 94,
            render: (v: boolean) => <Tag color={v ? 'green' : 'default'}>{v ? 'Activa' : 'Inactiva'}</Tag>,
          },
          ...(canManage ? [{
            title: 'Acciones', key: 'actions', width: 112,
            render: (_: unknown, w: WarehouseDto) => (
              <div className="inventory-actions">
                <Tooltip title="Editar bodega"><Button aria-label={`Editar bodega ${w.name}`} size="small" icon={<EditOutlined />} onClick={() => openModal(w)} /></Tooltip>
                <Popconfirm title="¿Eliminar?" onConfirm={() => remove(w.id)}>
                  <Tooltip title="Eliminar bodega"><Button aria-label={`Eliminar bodega ${w.name}`} size="small" danger icon={<DeleteOutlined />} /></Tooltip>
                </Popconfirm>
              </div>
            ),
          }] : []),
        ]}
      />

      <Modal
        className="inventory-modal"
        title={editing ? 'Editar bodega' : 'Nueva bodega'}
        open={modal}
        onOk={save}
        onCancel={saving ? undefined : () => setModal(false)}
        confirmLoading={saving}
        maskClosable={!saving}
        closable={!saving}
        okText="Guardar"
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="Nombre" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="description" label="Descripción">
            <Input.TextArea rows={2} />
          </Form.Item>
          <Form.Item name="location" label="Ubicación">
            <Input />
          </Form.Item>
          {editing && (
            <Form.Item name="isActive" label="Activa" valuePropName="checked">
              <Switch />
            </Form.Item>
          )}
        </Form>
      </Modal>
    </div>
  );
}
