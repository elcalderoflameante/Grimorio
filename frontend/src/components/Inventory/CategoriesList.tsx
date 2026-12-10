import { useEffect, useState } from 'react';
import { App as AntApp, Table, Button, Modal, Form, Input, ColorPicker, Popconfirm, Space, Typography, Tag, Tooltip } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons';
import { inventoryApi } from '../../services/api';
import type { InventoryCategoryDto } from '../../types';
import { formatError } from '../../utils/errorHandler';
import { useAuth } from '../../context/useAuth';
import { PERMISSIONS } from '../../constants/permissions';
import { normalizeInventorySearch } from '../../utils/inventoryPresentation';
import './InventoryTables.css';

const { Title } = Typography;

export default function CategoriesList() {
  const { message } = AntApp.useApp();

  const { hasPermission } = useAuth();
  const [categories, setCategories] = useState<InventoryCategoryDto[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<InventoryCategoryDto | null>(null);
  const [form] = Form.useForm();
  const canManage = hasPermission(PERMISSIONS.inventory.configManage);

  const load = async () => {
    setLoading(true);
    try {
      const res = await inventoryApi.getCategories();
      setCategories(res.data);
    } catch (e) {
      message.error(formatError(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const openModal = (c?: InventoryCategoryDto) => {
    setEditing(c ?? null);
    form.setFieldsValue(c ?? { name: '', description: '', color: '#1677ff' });
    setModal(true);
  };

  const save = async () => {
    const values = await form.validateFields();
    const color = typeof values.color === 'string' ? values.color : values.color?.toHexString?.() ?? values.color;
    setSaving(true);
    try {
      if (editing) {
        await inventoryApi.updateCategory(editing.id, { ...values, color });
      } else {
        await inventoryApi.createCategory({ ...values, color });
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
      await inventoryApi.deleteCategory(id);
      message.success('Eliminado');
      load();
    } catch (e) {
      message.error(formatError(e));
    }
  };

  return (
    <div>
      <div className="inventory-toolbar">
        <Title level={5} style={{ margin: 0 }}>Categorías</Title>
        {canManage && <Button type="primary" icon={<PlusOutlined />} onClick={() => openModal()}>
          Nueva categoría
        </Button>}
      </div>
      <div className="inventory-filters"><Input.Search aria-label="Buscar categorias" placeholder="Nombre o descripcion" value={search} allowClear onChange={e => { setSearch(e.target.value); setPage(1); }} /></div>

      <Table
        className="inventory-table" tableLayout="fixed"
        dataSource={categories.filter(category => normalizeInventorySearch(`${category.name} ${category.description ?? ''}`).includes(normalizeInventorySearch(search)))}
        rowKey="id"
        loading={loading}
        size="small"
        pagination={{ current: page, onChange: setPage, defaultPageSize: 10, showSizeChanger: true, pageSizeOptions: ['10', '20', '50'] }}
        columns={[
          {
            title: 'Nombre', dataIndex: 'name', key: 'name',
            render: (name: string, c: InventoryCategoryDto) => (
              <div><Space wrap>
                {c.color && <span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: c.color }} />}
                {name}
              </Space><span className="inventory-detail">{c.description}</span></div>
            ),
          },
          {
            title: 'Artículos', dataIndex: 'totalArticles', key: 'totalArticles',
            width: 80,
            render: (v: number) => <Tag color="blue">{v}</Tag>,
          },
          ...(canManage ? [{
            title: 'Acciones', key: 'actions', width: 112,
            render: (_: unknown, c: InventoryCategoryDto) => (
              <div className="inventory-actions">
                <Tooltip title="Editar categoria"><Button aria-label={`Editar categoria ${c.name}`} size="small" icon={<EditOutlined />} onClick={() => openModal(c)} /></Tooltip>
                <Popconfirm title="¿Eliminar?" onConfirm={() => remove(c.id)}>
                  <Tooltip title="Eliminar categoria"><Button aria-label={`Eliminar categoria ${c.name}`} size="small" danger icon={<DeleteOutlined />} /></Tooltip>
                </Popconfirm>
              </div>
            ),
          }] : []),
        ]}
      />

      <Modal
        className="inventory-modal"
        title={editing ? 'Editar categoría' : 'Nueva categoría'}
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
          <Form.Item name="color" label="Color">
            <ColorPicker format="hex" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
