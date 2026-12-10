import { useCallback, useEffect, useMemo, useState } from 'react';
import { App as AntApp, Table, Select, Space, Typography, Tag, Badge, Button, Input, Checkbox } from 'antd';
import { ReloadOutlined, WarningOutlined } from '@ant-design/icons';
import { inventoryApi } from '../../services/api';
import type { WarehouseStockDto, WarehouseDto, InventoryCategoryDto, ArticleType } from '../../types';
import { formatError } from '../../utils/errorHandler';
import { formatBranchDateTime } from '../../utils/branchTimeZone';
import './InventoryTables.css';
import { formatInventoryQuantity, normalizeInventorySearch } from '../../utils/inventoryPresentation';

const { Title } = Typography;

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

const formatQuantity = formatInventoryQuantity;

export default function CurrentStock() {
  const { message } = AntApp.useApp();

  const [stock, setStock] = useState<WarehouseStockDto[]>([]);
  const [bodegas, setBodegas] = useState<WarehouseDto[]>([]);
  const [categorias, setCategorias] = useState<InventoryCategoryDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterBodega, setFilterBodega] = useState<string | undefined>();
  const [filterCategoria, setFilterCategoria] = useState<string | undefined>();
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [negativeOnly, setNegativeOnly] = useState(false);
  const [filterTipo, setFilterTipo] = useState<ArticleType | undefined>();
  const [filterNombre, setFilterNombre] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, b, c] = await Promise.all([
        inventoryApi.getStock({ warehouseId: filterBodega, categoryId: filterCategoria, lowStockOnly }),
        inventoryApi.getWarehouses(),
        inventoryApi.getCategories(),
      ]);
      setStock(s.data);
      setBodegas(b.data);
      setCategorias(c.data);
    } catch (e) {
      message.error(formatError(e));
    } finally {
      setLoading(false);
    }
  }, [filterBodega, filterCategoria, lowStockOnly, message]);

  useEffect(() => { load(); }, [load]);

  const filteredStock = useMemo(() => {
    const search = normalizeInventorySearch(filterNombre);
    return stock.filter(s => (!filterTipo || s.type === filterTipo)
      && (!negativeOnly || s.quantity < 0)
      && (!search || normalizeInventorySearch(`${s.articleName} ${s.internalCode ?? ''}`).includes(search)));
  }, [stock, filterTipo, filterNombre, negativeOnly]);
  const bajoStockCount = filteredStock.filter(s => s.lowStock).length;
  const reservedCount = filteredStock.filter(s => s.reservedQuantity > 0).length;

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Space wrap>
          <Title level={5} style={{ margin: 0 }}>Stock Actual</Title>
          {bajoStockCount > 0 && (
            <Tag color="warning" icon={<WarningOutlined />}>
              {bajoStockCount} artículo{bajoStockCount > 1 ? 's' : ''} bajo stock
            </Tag>
          )}
          {reservedCount > 0 && (
            <Tag color="processing">
              {reservedCount} con reserva
            </Tag>
          )}
        </Space>
        <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>Actualizar</Button>
      </div>

      <div className="inventory-filters">
        <Input.Search
          allowClear
          aria-label="Buscar articulos por nombre o codigo"
          placeholder="Nombre o codigo interno"
          value={filterNombre}
          onChange={e => setFilterNombre(e.target.value)}
        />
        <Select
          allowClear
          aria-label="Filtrar por tipo"
          placeholder="Filtrar por tipo"
          value={filterTipo}
          options={Object.entries(TIPO_LABEL).map(([value, label]) => ({ value, label }))}
          onChange={setFilterTipo}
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
        <Checkbox checked={lowStockOnly} onChange={e => setLowStockOnly(e.target.checked)}>
          Solo bajo stock
        </Checkbox>
        <Checkbox checked={negativeOnly} onChange={e => setNegativeOnly(e.target.checked)}>Solo stock fisico negativo</Checkbox>
      </div>

      <Table
        className="inventory-table"
        dataSource={filteredStock}
        tableLayout="fixed"
        scroll={{ x: 900 }}
        rowKey={r => `${r.articleId}-${r.warehouseId}`}
        loading={loading}
        size="small"
        pagination={{ defaultPageSize: 30, showSizeChanger: true, pageSizeOptions: ['10', '30', '50', '100'] }}
        rowClassName={r => r.lowStock ? 'ant-table-row-danger' : ''}
        columns={[
          {
            title: 'Artículo', key: 'articulo',
            render: (_: unknown, s: WarehouseStockDto) => (
              <div>
                <span className="inventory-item-name">
                {s.lowStock && <WarningOutlined style={{ color: '#ff4d4f' }} />}
                {s.articleName}
                </span>
                <div className="inventory-item-meta">
                  <Tag color={TIPO_COLOR[s.type]}>{TIPO_LABEL[s.type] ?? s.type}</Tag>
                  {s.categoryName && <Typography.Text type="secondary">{s.categoryName}</Typography.Text>}
                  {s.internalCode && <Typography.Text type="secondary">{s.internalCode}</Typography.Text>}
                </div>
              </div>
            ),
          },
          { title: 'Bodega', dataIndex: 'warehouseName', key: 'warehouseName', width: 110 },
          {
            title: 'Stock fisico', key: 'cantidad', width: 110, align: 'right', className: 'inventory-quantity',
            render: (_: unknown, s: WarehouseStockDto) => (
              <Badge
                status={s.lowStock ? 'error' : 'success'}
                text={formatQuantity(s.quantity, s.unitSymbol)}
              />
            ),
          },
          {
            title: 'Reservado', key: 'reservedQuantity', width: 100, align: 'right', className: 'inventory-quantity',
            render: (_: unknown, s: WarehouseStockDto) =>
              s.reservedQuantity > 0
                ? <Tag color="processing">{formatQuantity(s.reservedQuantity, s.unitSymbol)}</Tag>
                : <Typography.Text type="secondary">0 {s.unitSymbol}</Typography.Text>,
          },
          {
            title: 'Disponible', key: 'availableQuantity', width: 110, align: 'right', className: 'inventory-quantity',
            render: (_: unknown, s: WarehouseStockDto) => (
              <Badge
                status={s.lowStock ? 'error' : 'success'}
                text={formatQuantity(s.availableQuantity, s.unitSymbol)}
              />
            ),
          },
          {
            title: 'Stock mín.', key: 'stockMin', width: 100, align: 'right', className: 'inventory-quantity',
            render: (_: unknown, s: WarehouseStockDto) => formatQuantity(s.minStock, s.unitSymbol),
          },
          {
            title: 'Última actualización', dataIndex: 'lastUpdatedAt', key: 'lastUpdatedAt',
            width: 136,
            render: (v: string) => formatBranchDateTime(v),
          },
        ]}
      />
    </div>
  );
}
