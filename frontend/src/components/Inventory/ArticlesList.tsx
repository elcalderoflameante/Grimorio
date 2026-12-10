import { useCallback, useEffect, useMemo, useState } from 'react';
import { App as AntApp, Table, Button, Modal, Form, Input, InputNumber, Select, Switch,
  Popconfirm, Typography, Tag, Badge, Row, Col, Tooltip, Checkbox } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, WarningOutlined, ReloadOutlined } from '@ant-design/icons';
import { inventoryApi } from '../../services/api';
import type {
  InventoryArticleDto, InventoryCategoryDto, MeasurementUnitDto, WarehouseDto, WarehouseStockDto,
  CreateInventoryArticleDto, ArticleType
} from '../../types';
import { formatError } from '../../utils/errorHandler';
import { useAuth } from '../../context/useAuth';
import { PERMISSIONS } from '../../constants/permissions';
import ArticleMenuUsage from './ArticleMenuUsage';
import './InventoryTables.css';
import { formatInventoryQuantity, normalizeInventorySearch } from '../../utils/inventoryPresentation';

const { Title } = Typography;

const TIPO_OPTIONS: { label: string; value: ArticleType }[] = [
  { label: 'Ingrediente', value: 'Ingredient' },
  { label: 'Producto terminado', value: 'FinishedProduct' },
  { label: 'Producto elaborado', value: 'ElaboratedProduct' },
  { label: 'Suministro', value: 'Supply' },
];

const TIPO_COLOR: Record<string, string> = {
  Ingredient: 'blue',
  FinishedProduct: 'green',
  ElaboratedProduct: 'purple',
  Supply: 'orange',
};

const TIPO_LABEL: Record<string, string> = {
  Ingredient: 'Ingrediente',
  FinishedProduct: 'Producto terminado',
  ElaboratedProduct: 'Producto elaborado',
  Supply: 'Suministro',
};

export default function ArticlesList() {
  const { message } = AntApp.useApp();

  const { hasPermission } = useAuth();
  const [articulos, setArticulos] = useState<InventoryArticleDto[]>([]);
  const [categorias, setCategorias] = useState<InventoryCategoryDto[]>([]);
  const [unidades, setUnidades] = useState<MeasurementUnitDto[]>([]);
  const [bodegas, setBodegas] = useState<WarehouseDto[]>([]);
  const [stock, setStock] = useState<WarehouseStockDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modal, setModal] = useState(false);
  const [filterBodega, setFilterBodega] = useState<string | undefined>();
  const [filterCategoria, setFilterCategoria] = useState<string | undefined>();
  const [filterTipo, setFilterTipo] = useState<ArticleType | undefined>();
  const [filterNombre, setFilterNombre] = useState('');
  const [negativeOnly, setNegativeOnly] = useState(false);
  const [editing, setEditing] = useState<InventoryArticleDto | null>(null);
  const [form] = Form.useForm();
  const canManage = hasPermission(PERMISSIONS.inventory.articlesManage);

  const loadCatalogos = useCallback(async () => {
    const [c, u] = await Promise.all([
      inventoryApi.getCategories(),
      inventoryApi.getUnits(),
    ]);
    setCategorias(c.data);
    setUnidades(u.data);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [a, c, u, b, s] = await Promise.all([
        inventoryApi.getArticles({ categoryId: filterCategoria, type: filterTipo }),
        inventoryApi.getCategories(),
        inventoryApi.getUnits(),
        inventoryApi.getWarehouses(),
        inventoryApi.getStock({ warehouseId: filterBodega, categoryId: filterCategoria }),
      ]);
      setArticulos(a.data);
      setCategorias(c.data);
      setUnidades(u.data);
      setBodegas(b.data);
      setStock(s.data);
    } catch (e) {
      message.error(formatError(e));
      // Si falla la carga de artículos, igual cargamos los catálogos para el formulario
      try { await loadCatalogos(); } catch { /* silencioso */ }
    } finally {
      setLoading(false);
    }
  }, [filterBodega, filterCategoria, filterTipo, loadCatalogos, message]);

  useEffect(() => { load(); }, [load]);

  const openModal = async (a?: InventoryArticleDto) => {
    setEditing(a ?? null);
    if (a) {
      form.setFieldsValue({
        name: a.name,
        description: a.description,
        internalCode: a.internalCode,
        type: a.type,
        categoryId: a.categoryId,
        baseUnitId: a.baseUnitId,
        minStock: a.minStock,
        stockAlertActive: a.stockAlertActive,
        allowNegativeStock: a.allowNegativeStock ?? false,
        isActive: a.isActive,
      });
    } else {
      form.resetFields();
      form.setFieldsValue({ stockAlertActive: true, allowNegativeStock: false, isActive: true, type: 'Ingredient', minStock: 0 });
    }
    // Siempre recarga catálogos al abrir el modal para evitar datos stale
    try { await loadCatalogos(); } catch { /* silencioso */ }
    setModal(true);
  };

  const save = async () => {
    const values = await form.validateFields();
    setSaving(true);
    try {
      if (editing) {
        await inventoryApi.updateArticle(editing.id, values);
      } else {
        await inventoryApi.createArticle(values as CreateInventoryArticleDto);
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
      await inventoryApi.deleteArticle(id);
      message.success('Eliminado');
      load();
    } catch (e) {
      message.error(formatError(e));
    }
  };

  const stockByArticle = useMemo(() => {
    const map = new Map<string, WarehouseStockDto>();
    for (const row of stock) map.set(row.articleId, row);
    return map;
  }, [stock]);

  const filteredArticulos = useMemo(() => {
    const search = normalizeInventorySearch(filterNombre);
    return articulos.filter(a => {
      const matchesWarehouse = !filterBodega || stockByArticle.has(a.id);
      const matchesName = !search || normalizeInventorySearch(`${a.name} ${a.internalCode ?? ''}`).includes(search);
      const quantity = filterBodega ? stockByArticle.get(a.id)?.quantity : a.totalStock;
      return matchesWarehouse && matchesName && (!negativeOnly || (quantity != null && quantity < 0));
    });
  }, [articulos, filterBodega, filterNombre, stockByArticle, negativeOnly]);

  const renderStock = (article: InventoryArticleDto) => {
    const warehouseStock = stockByArticle.get(article.id);
    const quantity = filterBodega && warehouseStock ? warehouseStock.quantity : article.totalStock;
    const lowStock = filterBodega && warehouseStock ? warehouseStock.lowStock : article.lowStock;
    const unit = filterBodega && warehouseStock ? warehouseStock.unitSymbol : article.baseUnitSymbol;

    return (
      <Badge
        status={lowStock ? 'error' : 'success'}
        text={formatInventoryQuantity(quantity, unit)}
      />
    );
  };

  return (
    <div>
      <div className="inventory-toolbar">
        <Title level={5} style={{ margin: 0 }}>Artículos</Title>
        {canManage && (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => openModal()}>
            Nuevo artículo
          </Button>
        )}
      </div>

      <div className="inventory-filters">
        <Input.Search
          allowClear
          placeholder="Nombre o codigo interno"
          aria-label="Buscar articulos por nombre o codigo"
          value={filterNombre}
          onChange={(e) => setFilterNombre(e.target.value)}
        />
        <Select
          allowClear
          placeholder="Filtrar por bodega"
          aria-label="Filtrar por bodega"
          options={bodegas.map(b => ({ label: b.name, value: b.id }))}
          onChange={setFilterBodega}
        />
        <Select
          allowClear
          placeholder="Filtrar por categoría"
          aria-label="Filtrar por categoria"
          options={categorias.map(c => ({ label: c.name, value: c.id }))}
          onChange={setFilterCategoria}
        />
        <Select
          allowClear
          placeholder="Filtrar por tipo"
          aria-label="Filtrar por tipo"
          options={TIPO_OPTIONS}
          onChange={setFilterTipo}
        />
        <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>Actualizar</Button>
        <Checkbox checked={negativeOnly} onChange={e => setNegativeOnly(e.target.checked)}>Solo stock fisico negativo</Checkbox>
      </div>

      <Table
        className="inventory-table"
        dataSource={filteredArticulos}
        tableLayout="fixed"
        scroll={{ x: 800 }}
        rowKey="id"
        loading={loading}
        size="small"
        pagination={{ defaultPageSize: 20, showSizeChanger: true, pageSizeOptions: ['10', '20', '50'] }}
        columns={[
          {
            title: 'Nombre', key: 'nombre',
            render: (_: unknown, a: InventoryArticleDto) => (
              <div>
                <span className="inventory-item-name">
                {a.lowStock && <WarningOutlined style={{ color: '#faad14' }} />}
                {a.name}
                </span>
                <div className="inventory-item-meta">
                {a.internalCode && <Typography.Text type="secondary">{a.internalCode}</Typography.Text>}
                {!a.isActive && <Tag>Inactivo</Tag>}
                {a.allowNegativeStock && <Tag color="gold">Negativos permitidos</Tag>}
                </div>
              </div>
            ),
          },
          {
            title: 'Tipo', dataIndex: 'type', key: 'tipo', width: 140,
            render: (v: ArticleType) => <Tag color={TIPO_COLOR[v]}>{TIPO_LABEL[v] ?? v}</Tag>,
          },
          { title: 'Categoría', dataIndex: 'categoryName', key: 'categoryName', width: 120 },
          {
            title: 'Stock', key: 'stock', width: 110, align: 'right', className: 'inventory-quantity',
            render: (_: unknown, a: InventoryArticleDto) => renderStock(a),
          },
          {
            title: 'Stock mín.', key: 'stockMin', width: 100, align: 'right', className: 'inventory-quantity',
            render: (_: unknown, a: InventoryArticleDto) => formatInventoryQuantity(a.minStock, a.baseUnitSymbol),
          },
          {
            title: 'Acciones', key: 'acciones', width: canManage ? 112 : 60, fixed: 'right',
            render: (_: unknown, a: InventoryArticleDto) => (
              <div className="inventory-actions">
                <ArticleMenuUsage articleId={a.id} articleName={a.name} />
                {canManage && <>
                <Tooltip title="Editar articulo"><Button size="small" aria-label={`Editar ${a.name}`} icon={<EditOutlined />} onClick={() => openModal(a)} /></Tooltip>
                <Popconfirm title="¿Eliminar?" onConfirm={() => remove(a.id)}>
                  <Tooltip title="Eliminar articulo"><Button size="small" danger aria-label={`Eliminar ${a.name}`} icon={<DeleteOutlined />} /></Tooltip>
                </Popconfirm>
                </>}
              </div>
            ),
          },
        ]}
      />

      <Modal
        className="inventory-modal"
        title={editing ? 'Editar artículo' : 'Nuevo artículo'}
        open={modal}
        onOk={save}
        onCancel={saving ? undefined : () => setModal(false)}
        confirmLoading={saving}
        maskClosable={!saving}
        closable={!saving}
        okText="Guardar"
        width={600}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="Nombre" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="internalCode" label="Código interno">
            <Input />
          </Form.Item>
          <Form.Item name="description" label="Descripción">
            <Input.TextArea rows={2} />
          </Form.Item>
          <Row gutter={12}>
            <Col span={8}>
              <Form.Item name="type" label="Tipo" rules={[{ required: true }]}>
                <Select options={TIPO_OPTIONS} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="categoryId" label="Categoría" rules={[{ required: true }]}>
                <Select
                  options={categorias.map(c => ({ label: c.name, value: c.id }))}
                  placeholder="Seleccionar"
                  style={{ width: '100%' }}
                />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="baseUnitId" label="Unidad base" rules={[{ required: true }]}>
                <Select
                  options={unidades.map(u => ({ label: `${u.name} (${u.symbol})`, value: u.id }))}
                  placeholder="Seleccionar"
                  style={{ width: '100%' }}
                />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={12} align="bottom">
            <Col span={12}>
              <Form.Item name="minStock" label="Stock mínimo">
                <InputNumber style={{ width: '100%' }} min={0} />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item name="stockAlertActive" label="Alerta de stock" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
            {editing && (
              <Col span={6}>
                <Form.Item name="isActive" label="Activo" valuePropName="checked">
                  <Switch />
                </Form.Item>
              </Col>
            )}
          </Row>
          <Form.Item name="allowNegativeStock" label="Permitir stock negativo" valuePropName="checked"
            tooltip="Permite reservar y descontar este articulo aunque el saldo sea insuficiente. El consumo sigue registrado y las alertas permanecen activas. No habilita platos ni articulos desactivados.">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
