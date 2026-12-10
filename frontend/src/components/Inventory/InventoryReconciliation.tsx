import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Drawer, Input, Select, Space, Table, Tag, Typography, Grid, Descriptions, Tooltip } from 'antd';
import { ReloadOutlined, UnorderedListOutlined } from '@ant-design/icons';
import { inventoryApi } from '../../services/api';
import type { StockMovementDto } from '../../types';
import type { InventoryReconciliationDto, InventoryReconciliationFindingDto } from '../../types/inventoryReconciliation';
import { formatBranchDateTime } from '../../utils/branchTimeZone';
import { formatError } from '../../utils/errorHandler';
import StockMovementTrace from './StockMovementTrace';
import { formatInventoryQuantity } from '../../utils/inventoryPresentation';
import './InventoryTables.css';

const severityLabels = { Confirmed: 'Inconsistencia confirmada', Review: 'Revisar', Incomplete: 'Trazabilidad incompleta' };
const severityColors = { Confirmed: 'error', Review: 'warning', Incomplete: 'default' };
const quantity = formatInventoryQuantity;

export default function InventoryReconciliation() {
  const screens = Grid.useBreakpoint();
  const [result, setResult] = useState<InventoryReconciliationDto>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [search, setSearch] = useState('');
  const [severity, setSeverity] = useState<string>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selected, setSelected] = useState<InventoryReconciliationFindingDto>();
  const [movements, setMovements] = useState<StockMovementDto[]>([]);
  const [movementError, setMovementError] = useState<string>();
  const [movementsLoading, setMovementsLoading] = useState(false);
  const request = useRef(0);
  const load = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    setError(undefined);
    try {
      const response = await inventoryApi.getReconciliation({ search, severity, page, pageSize });
      if (request.current === id) setResult(response.data);
    } catch (e) {
      if (request.current === id) setError(formatError(e));
    } finally {
      if (request.current === id) setLoading(false);
    }
  }, [search, severity, page, pageSize]);
  useEffect(() => { void load(); return () => { request.current++; }; }, [load]);
  useEffect(() => {
    if (!selected) return;
    let active = true;
    setMovements([]);
    setMovementError(undefined);
    setMovementsLoading(true);
    inventoryApi.getMovements({ articleId: selected.articleId, warehouseId: selected.warehouseId, pageSize: 200 })
      .then(response => { if (active) setMovements(response.data); })
      .catch(e => { if (active) setMovementError(formatError(e)); })
      .finally(() => { if (active) setMovementsLoading(false); });
    return () => { active = false; };
  }, [selected]);
  const findings = result?.findings ?? [];
  return <div>
    <div className="inventory-toolbar">
      <Typography.Title level={5} style={{ margin: 0 }}>Conciliación de inventario</Typography.Title>
      <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void load()}>Actualizar</Button>
    </div>
    {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 12 }} />}
    {result && <Space wrap style={{ marginBottom: 16 }}>
      <Typography.Text type="secondary">{formatBranchDateTime(result.checkedAt)} · {result.checkedBalances} saldos revisados</Typography.Text>
      <Tag color="error">{result.confirmedCount} inconsistencias</Tag>
      <Tag color="warning">{result.reviewCount} por revisar</Tag>
      <Tag>{result.incompleteCount} sin trazabilidad completa</Tag>
    </Space>}
    <div className="inventory-filters">
      <Input.Search aria-label="Buscar en conciliacion" allowClear placeholder="Artículo, bodega o referencia"
        onSearch={value => { setSearch(value); setPage(1); }} />
      <Select aria-label="Estado de conciliacion" allowClear placeholder="Estado" value={severity} onChange={value => { setSeverity(value); setPage(1); }}
        options={Object.entries(severityLabels).map(([value, label]) => ({ value, label }))} />
    </div>
    <Table className="inventory-table" tableLayout="fixed" dataSource={findings} loading={loading} size="small"
      rowKey={x => `${x.code}-${x.articleId}-${x.warehouseId}-${x.sourceId || ''}-${x.unitSymbol || ''}`}
      scroll={screens.lg ? { x: 880 } : undefined} pagination={{ current: page, pageSize, total: result?.totalFindings ?? 0, showSizeChanger: true,
        onChange: (nextPage, nextSize) => { setPage(nextPage); setPageSize(nextSize); } }}
      locale={{ emptyText: result ? 'Sin hallazgos en esta consulta' : 'Sin diagnóstico disponible' }}
      expandable={{ expandedRowRender: x => <Space orientation="vertical">
        <Descriptions size="small" column={1} items={[
          { key: 'message', label: 'Hallazgo', children: x.message },
          { key: 'expected', label: 'Esperado', children: quantity(x.expectedQuantity, x.unitSymbol) },
          { key: 'actual', label: 'Registrado', children: quantity(x.actualQuantity, x.unitSymbol) },
          { key: 'reference', label: 'Referencia', children: x.reference || '-' },
        ]} />
        {x.sourceId && <Typography.Text copyable>{x.sourceId}</Typography.Text>}
        <Button icon={<UnorderedListOutlined />} onClick={() => setSelected(x)}>Ver movimientos</Button>
      </Space> }}
      columns={[
        { title: 'Artículo / bodega', render: (_, x) => <div><strong>{x.articleName}</strong><span className="inventory-detail">{x.warehouseName}</span>
          {!screens.lg && <Tag color={severityColors[x.severity]}>{severityLabels[x.severity]}</Tag>}</div> },
        { title: 'Estado', dataIndex: 'severity', width: 168, responsive: ['lg'], render: (value: InventoryReconciliationFindingDto['severity']) => <Tag color={severityColors[value]}>{severityLabels[value]}</Tag> },
        { title: 'Hallazgo / referencia', width: 280, responsive: ['lg'], render: (_, x) => <div>{x.message}<span className="inventory-detail">{x.reference}</span></div> },
        { title: 'Saldos', width: 156, align: 'right', responsive: ['lg'], render: (_, x) => <div>Esperado: {quantity(x.expectedQuantity, x.unitSymbol)}<span className="inventory-detail">Registrado: {quantity(x.actualQuantity, x.unitSymbol)}</span></div> },
        { title: '', width: 72, fixed: 'right', render: (_, x) => <div className="inventory-actions"><Tooltip title="Ver movimientos"><Button aria-label={`Movimientos de ${x.articleName}`} icon={<UnorderedListOutlined />} onClick={() => setSelected(x)} /></Tooltip></div> },
      ]} />
    <Drawer rootClassName="inventory-drawer" title={selected ? `${selected.articleName} · ${selected.warehouseName}` : 'Movimientos'}
      open={!!selected} onClose={() => setSelected(undefined)} size="large" styles={{ body: { padding: 16 } }}>
      {movementError && <Alert type="error" title={movementError} />}
      <div className="inventory-review-context"><strong>{selected?.articleName}</strong><span className="inventory-detail">{selected?.warehouseName} · Ultimos 200 movimientos</span></div>
      <Table className="inventory-table" tableLayout="fixed" dataSource={movements} loading={movementsLoading} rowKey="id" size="small" scroll={{ x: 600 }}
        pagination={{ defaultPageSize: 15 }} expandable={{ expandedRowRender: x => <StockMovementTrace movementId={x.id} /> }}
        columns={[
          { title: 'Fecha', dataIndex: 'movedAt', render: (v: string) => formatBranchDateTime(v) },
          { title: 'Cantidad base', render: (_, x) => quantity(x.baseQuantity, x.baseUnitSymbol) },
          { title: 'Referencia', dataIndex: 'reference' },
        ]} />
    </Drawer>
  </div>;
}
