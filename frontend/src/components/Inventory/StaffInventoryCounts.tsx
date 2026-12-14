import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Alert, App, Button, Card, DatePicker, Drawer, Form, Input, Modal, Select, Space, Switch, Table, Tabs, Tag, Typography, Grid, Checkbox, Tooltip } from 'antd';
import { DownloadOutlined, PlusOutlined, ReloadOutlined, QuestionCircleOutlined, EyeOutlined, DeleteOutlined, HolderOutlined, ArrowUpOutlined, ArrowDownOutlined } from '@ant-design/icons';
import { DndContext, closestCenter, PointerSensor, KeyboardSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { helpEnabled } from '../../services/help';
import dayjs from 'dayjs';
import { useAuth } from '../../context/useAuth';
import { PERMISSIONS } from '../../constants/permissions';
import { staffInventoryCountsApi as api } from '../../services/staffInventoryCounts';
import type { CountArea, CountCatalog, StaffCount } from '../../types/staffInventoryCounts';
import { formatError } from '../../utils/errorHandler';
import { formatBranchDateTime } from '../../utils/branchTimeZone';
import { formatInventoryQuantity, normalizeInventorySearch } from '../../utils/inventoryPresentation';
import './InventoryTables.css';

const statuses: Record<string, string> = { Draft: 'Borrador', Submitted: 'Pendiente de revisión', Reviewed: 'Revisado', Dismissed: 'Descartado', RecountRequested: 'Reconteo solicitado', Recounted: 'Con reconteo enviado' };
const days = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const qty = (v: number | null) => formatInventoryQuantity(v);
const differenceLabel = (value: number | null) => value == null ? 'Sin comparar' : value < 0 ? 'Faltante' : value > 0 ? 'Sobrante' : 'Sin diferencia';

function SortableCountRule({ id, index, total, move, children }: {
  id: number; index: number; total: number; move: (from: number, to: number) => void; children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  return <tr ref={setNodeRef} className={isDragging ? 'count-rule-dragging' : undefined}
    style={{ transform: CSS.Translate.toString(transform), transition }}>
    <td><div className="count-rule-order-controls">
      <Tooltip title="Arrastrar para ordenar"><Button ref={setActivatorNodeRef} {...attributes} {...listeners}
        aria-label={`Arrastrar articulo ${index + 1}`} className="count-rule-drag-handle" icon={<HolderOutlined />} /></Tooltip>
      <Tooltip title="Subir articulo"><Button aria-label={`Subir articulo ${index + 1}`} icon={<ArrowUpOutlined />}
        disabled={index === 0} onClick={() => move(index, index - 1)} /></Tooltip>
      <Tooltip title="Bajar articulo"><Button aria-label={`Bajar articulo ${index + 1}`} icon={<ArrowDownOutlined />}
        disabled={index === total - 1} onClick={() => move(index, index + 1)} /></Tooltip>
    </div></td>{children}
  </tr>;
}

export default function StaffInventoryCounts() {
  const screens = Grid.useBreakpoint();
  const { hasPermission } = useAuth();
  const { message } = App.useApp();
  const canView = hasPermission(PERMISSIONS.inventory.countsView);
  const canManage = hasPermission(PERMISSIONS.inventory.countsManage);
  const canReview = hasPermission(PERMISSIONS.inventory.countsReview);
  const [tab, setTab] = useState(canView ? 'pending' : 'config');
  const [counts, setCounts] = useState<StaffCount[]>([]);
  const [catalog, setCatalog] = useState<CountCatalog>();
  const [range, setRange] = useState<[string, string]>([dayjs().subtract(30, 'day').format('YYYY-MM-DD'), dayjs().format('YYYY-MM-DD')]);
  const [status, setStatus] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [selected, setSelected] = useState<StaffCount>();
  const [editing, setEditing] = useState<CountArea>();
  const [saving, setSaving] = useState(false);
  const [decision, setDecision] = useState('Reviewed');
  const [notes, setNotes] = useState('');
  const [search, setSearch] = useState('');
  const [differenceFilter, setDifferenceFilter] = useState('all');
  const [onlyDifferentLines, setOnlyDifferentLines] = useState(false);
  const [version, setVersion] = useState<string>();
  const [form] = Form.useForm<CountArea>();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const load = useCallback(async () => {
    setLoading(true); setError(undefined);
    try {
      if (tab === 'pending' || tab === 'history') {
        const response = await api.list({ from: range[0], to: range[1], status: tab === 'pending' ? 'Submitted' : status });
        setCounts(response.data);
      } else if (tab === 'config' && canManage) setCatalog((await api.catalog()).data);
    } catch (e) { setError(formatError(e)); } finally { setLoading(false); }
  }, [tab, range, status, canManage]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    let active = true;
    fetch('/downloads/inventory-version.json').then(r => r.ok ? r.json() : null)
      .then((v: { versionName?: string; apkUrl?: string } | null) => { if (active && v?.apkUrl === '/downloads/grimorio-inventario.apk') setVersion(v.versionName); })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);
  const edit = (area?: CountArea) => {
    const value = area ?? { id: '', name: '', isActive: true, userIds: [], rules: [] };
    form.resetFields();
    form.setFieldsValue(value);
    setEditing(value);
  };
  const save = async () => {
    let value: CountArea;
    try { value = await form.validateFields(); } catch { return; }
    setSaving(true);
    try { await api.saveArea({ ...value, id: editing?.id ?? '' }); setEditing(undefined); message.success('Área guardada'); await load(); }
    catch (e) { message.error(formatError(e)); } finally { setSaving(false); }
  };
  const review = async () => {
    if (!selected || !notes.trim()) return;
    setSaving(true);
    try { setSelected((await api.review(selected.id, decision, notes)).data); setNotes(''); message.success('Revisión guardada. Las existencias no se modificaron.'); await load(); }
    catch (e) { message.error(formatError(e)); } finally { setSaving(false); }
  };
  const showDetail = async (row: StaffCount) => {
    try { setSelected((await api.detail(row.id)).data); setNotes(''); setDecision('Reviewed'); setOnlyDifferentLines(false); }
    catch (e) { message.error(formatError(e)); }
  };
  const filteredCounts = counts.filter(count => normalizeInventorySearch(`${count.areaName} ${count.counterName}`).includes(normalizeInventorySearch(search)) &&
    (differenceFilter === 'all' || count.lines.some(line => line.difference != null &&
      (differenceFilter === 'shortage' ? line.difference < 0 : differenceFilter === 'surplus' ? line.difference > 0 : line.difference !== 0))));
  const reviewControls = canReview && selected?.status === 'Submitted' ? <Space orientation="vertical" style={{ width: '100%' }}>
    <Select aria-label="Decision de revision" value={decision} onChange={setDecision} style={{ width: '100%' }} options={[
      { value: 'Reviewed', label: 'Marcar como revisado' }, { value: 'Dismissed', label: 'Descartar con motivo' }, { value: 'RecountRequested', label: 'Solicitar nuevo conteo' },
    ]} />
    <Input.TextArea aria-label="Motivo de revision" value={notes} onChange={e => setNotes(e.target.value)} maxLength={2000} rows={2} placeholder="Motivo u observacion de la revision (obligatorio)" />
    <Button type="primary" disabled={!notes.trim()} loading={saving} onClick={() => void review()}>Guardar revisión</Button>
  </Space> : null;
  const countTable = <>
    <div className="inventory-filters">
      <DatePicker.RangePicker value={[dayjs(range[0]), dayjs(range[1])]} allowClear={false} onChange={values => {
        if (values?.[0] && values[1]) setRange([values[0].format('YYYY-MM-DD'), values[1].format('YYYY-MM-DD')]);
      }} />
      {tab === 'history' && <Select allowClear placeholder="Todos los estados" value={status} onChange={setStatus} style={{ width: 230 }} options={Object.entries(statuses).map(([value, label]) => ({ value, label }))} />}
      <Input.Search aria-label="Buscar conteos" placeholder="Area o responsable" allowClear value={search} onChange={e => setSearch(e.target.value)} />
      <Select aria-label="Filtrar diferencias de conteos" value={differenceFilter} onChange={setDifferenceFilter} options={[
        { value: 'all', label: 'Todos los conteos' }, { value: 'different', label: 'Con diferencias' },
        { value: 'shortage', label: 'Con faltantes' }, { value: 'surplus', label: 'Con sobrantes' },
      ]} />
    </div>
    <Table<StaffCount> className="inventory-table" size="small" tableLayout="fixed" rowKey="id" loading={loading} dataSource={filteredCounts} scroll={screens.lg ? { x: 820 } : undefined} pagination={{ pageSize: 20 }}
      columns={[
        { title: 'Conteo', key: 'count', render: (_, count) => <div><strong>{count.areaName}</strong>
          <span className="inventory-detail">{count.businessDate} · {count.counterName}</span>
          {!screens.lg && <Tag color={count.status === 'Submitted' ? 'orange' : undefined}>{statuses[count.status] ?? count.status}</Tag>}</div> },
        { title: 'Estado', dataIndex: 'status', width: 170, responsive: ['lg'], render: v => <Tag color={v === 'Submitted' ? 'orange' : undefined}>{statuses[v] ?? v}</Tag> },
        { title: 'Diferencias', width: 100, responsive: ['lg'], render: (_, x) => x.status === 'Draft' ? '—' : x.lines.filter(l => l.difference != null && l.difference !== 0).length },
        { title: 'Enviado', width: 150, responsive: ['lg'], render: (_, x) => x.submittedAt ? formatBranchDateTime(x.submittedAt) : '—' },
        { title: '', width: 72, fixed: 'right', render: (_, x) => <div className="inventory-actions"><Tooltip title="Revisar detalle"><Button aria-label={`Revisar conteo ${x.areaName} ${x.businessDate}`} icon={<EyeOutlined />} onClick={() => void showDetail(x)} /></Tooltip></div> },
      ]} />
    <Typography.Text type="secondary">Hasta 500 conteos por consulta. Usa el rango de fechas para consultar periodos anteriores.</Typography.Text>
  </>;
  const config = <>
    <Typography.Paragraph>Asigna cada artículo y bodega a un área. Varias personas pueden contar la misma área con su propio PIN. Las cantidades se ingresan en la unidad base del artículo.</Typography.Paragraph>
    <Alert type="info" showIcon title="Acceso por PIN" description="Asigna el permiso «Realizar conteos del personal con PIN» al rol correspondiente y configura su PIN en Usuarios. Luego selecciona aquí las personas autorizadas para cada área." style={{ marginBottom: 16 }} />
    <Button type="primary" icon={<PlusOutlined />} onClick={() => edit()} style={{ marginBottom: 16 }}>Nueva área</Button>
    <div className="inventory-filters"><Input.Search aria-label="Buscar areas de conteo" placeholder="Area o responsable" value={search} allowClear onChange={e => setSearch(e.target.value)} /></div>
    <Table<CountArea> className="inventory-table" tableLayout="fixed" size="small" rowKey="id" dataSource={catalog?.areas.filter(area => normalizeInventorySearch(`${area.name} ${area.userIds.map(id => catalog.users.find(user => user.id === id)?.name ?? '').join(' ')}`).includes(normalizeInventorySearch(search)))} loading={loading} columns={[
      { title: 'Área / responsables', render: (_, x) => <div><strong>{x.name}</strong><span className="inventory-detail">{x.userIds.map(id => catalog?.users.find(u => u.id === id)?.name ?? 'Usuario inactivo').join(', ')}</span></div> },
      { title: 'Artículos', width: 80, render: (_, x) => x.rules.length }, { title: 'Estado', width: 88, render: (_, x) => x.isActive ? 'Activa' : 'Inactiva' },
      { title: '', width: 72, render: (_, x) => <div className="inventory-actions"><Tooltip title="Editar area"><Button aria-label={`Editar area ${x.name}`} icon={<EyeOutlined />} onClick={() => edit(x)} /></Tooltip></div> },
    ]} />
  </>;
  return <div>
    <div className="inventory-toolbar">
      <Typography.Title level={4} style={{ margin: 0 }}>Conteos del personal</Typography.Title>
      <Space wrap>
        {helpEnabled && <Button icon={<QuestionCircleOutlined />} href={`/ayuda/${tab === 'config' ? 'inventario-configurar' : tab === 'download' ? 'inventario-instalar' : 'inventario-revisar'}`} target="_blank" rel="noopener noreferrer">Ayuda del módulo</Button>}
        <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void load()}>Actualizar</Button>
      </Space>
    </div>
    <Alert type="info" showIcon title="Los conteos no modifican el inventario" description="El personal cuenta antes del cierre y administración revisa por la mañana. Cada saldo de comparación queda guardado al registrar la cantidad. Si se necesita un ajuste, se registra por separado en Movimientos con la autorización correspondiente." style={{ marginBottom: 16 }} />
    {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
    <Tabs activeKey={tab} onChange={setTab} items={[
      ...(canView ? [{ key: 'pending', label: screens.md ? 'Pendientes de revisión' : 'Pendientes', children: countTable }, { key: 'history', label: 'Historial', children: countTable }] : []),
      ...(canManage ? [{ key: 'config', label: screens.md ? 'Áreas y frecuencias' : 'Áreas', children: config }] : []),
      { key: 'download', label: 'Descargar app', children: <Card title="Grimorio Inventario · Android">
        <Typography.Paragraph>Ingresa con tu sucursal, usuario y PIN habitual. Verás solamente las áreas que tienes asignadas.</Typography.Paragraph>
        {version ? <Button type="primary" icon={<DownloadOutlined />} href="/downloads/grimorio-inventario.apk" download>Descargar APK · {version}</Button>
          : <Alert type="warning" title="La APK todavía no está publicada en este servidor." />}
        <Typography.Paragraph style={{ marginTop: 16 }}>Abre esta sección desde el teléfono, descarga el archivo e instálalo. Si Android lo solicita, permite la instalación desde el navegador.</Typography.Paragraph>
      </Card> },
    ]} />
    <Drawer rootClassName="inventory-drawer" open={!!selected} onClose={() => setSelected(undefined)} size="large" footer={reviewControls} title={selected ? `${selected.areaName} · ${selected.businessDate}` : ''}>
      {selected && <>
        <div className="inventory-review-context"><strong>{selected.counterName}</strong> · {statuses[selected.status]}
          <div><Checkbox checked={onlyDifferentLines} onChange={e => setOnlyDifferentLines(e.target.checked)}>Solo lineas con diferencias</Checkbox></div></div>
        {selected.recountOfId && <Typography.Paragraph>Reconteo de <Typography.Text copyable>{selected.recountOfId}</Typography.Text></Typography.Paragraph>}
        <Table className="inventory-table" tableLayout="fixed" rowKey="id" dataSource={selected.lines.filter(line => !onlyDifferentLines || (line.difference != null && line.difference !== 0))} size="small" scroll={screens.md ? { x: 700 } : undefined} pagination={false} columns={[
          { title: 'Artículo', render: (_, line) => <div><strong>{line.articleName}</strong><span className="inventory-detail">{line.warehouseName} · {line.unitSymbol}</span>
            {!screens.md && <><span className="inventory-detail">Sistema: {qty(line.expectedQuantity)} · Contado: {qty(line.quantity)}</span><span className="inventory-detail">{line.countedAt ? formatBranchDateTime(line.countedAt) : '-'}</span></>}
            {line.notes && <span className="inventory-detail">{line.notes}</span>}</div> },
          { title: 'Sistema al contar', dataIndex: 'expectedQuantity', width: 120, responsive: ['md'], align: 'right', render: qty }, { title: 'Contado', dataIndex: 'quantity', width: 100, responsive: ['md'], align: 'right', render: qty },
          { title: 'Diferencia', dataIndex: 'difference', width: 132, align: 'right', render: (v: number | null) => <div><Typography.Text type={v != null && v < 0 ? 'danger' : v != null && v > 0 ? 'warning' : undefined}>{qty(v)}</Typography.Text><span className="inventory-detail">{differenceLabel(v)}</span></div> },
          { title: 'Registrado', dataIndex: 'countedAt', width: 132, responsive: ['md'], render: v => v ? formatBranchDateTime(v) : '—' },
        ]} />
        {selected.reviewNotes && <Alert style={{ marginTop: 16 }} type="info" title={selected.reviewNotes} description={`${selected.reviewerName ?? ''} · ${selected.reviewedAt ? formatBranchDateTime(selected.reviewedAt) : ''}`} />}
      </>}
    </Drawer>
    <Modal className="inventory-modal inventory-count-area-modal" forceRender open={!!editing} title={editing?.id ? 'Editar área de conteo' : 'Nueva área de conteo'} width={1000} onCancel={() => setEditing(undefined)} onOk={() => void save()} confirmLoading={saving}>
      <Form form={form} layout="vertical">
        <div className="inventory-count-area-heading">
          <Form.Item name="name" label="Nombre" rules={[{ required: true, whitespace: true, max: 120 }]}><Input placeholder="Cocina, bar, mesas…" /></Form.Item>
          <Form.Item name="isActive" label="Área activa" valuePropName="checked"><Switch /></Form.Item>
        </div>
        <Form.Item name="userIds" label="Personas autorizadas" rules={[{ required: true, type: 'array', min: 1 }]}><Select mode="multiple" showSearch optionFilterProp="label" options={catalog?.users.map(u => ({ value: u.id, label: u.name }))} /></Form.Item>
        <Form.List name="rules">{(fields, { add, remove, move }) => <>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }: DragEndEvent) => {
            if (over && active.id !== over.id) {
              const from = fields.findIndex(field => field.key === active.id), to = fields.findIndex(field => field.key === over.id);
              if (from >= 0 && to >= 0) move(from, to);
            }
          }} accessibility={{ screenReaderInstructions: { draggable: 'Pulsa espacio para mover el articulo, usa las flechas para ordenar, espacio para confirmar o Escape para cancelar.' } }}>
          <SortableContext items={fields.map(field => field.key)} strategy={verticalListSortingStrategy}>
          <div className="inventory-count-rules" role="region" aria-label="Articulos del area de conteo" tabIndex={0}>
            <table className="inventory-count-rules-table">
              <colgroup><col className="count-rule-order" /><col className="count-rule-article" /><col className="count-rule-warehouse" /><col className="count-rule-frequency" /><col className="count-rule-day" /><col className="count-rule-action" /></colgroup>
              <thead><tr><th scope="col">Orden</th><th scope="col">Artículo y unidad</th><th scope="col">Bodega</th><th scope="col">Frecuencia</th><th scope="col">Día semanal</th><th scope="col"><span className="count-rule-action-label">Acciones</span></th></tr></thead>
              <tbody>{fields.map(field => <SortableCountRule key={field.key} id={field.key} index={field.name} total={fields.length} move={move}>
                <td><Form.Item name={[field.name, 'articleId']} label="Artículo y unidad" rules={[{ required: true }]}><Select aria-label={`Articulo y unidad ${field.name + 1}`} showSearch optionFilterProp="label" options={catalog?.articles.map(a => ({ value: a.id, label: `${a.name} (${a.unitSymbol})` }))} /></Form.Item></td>
                <td><Form.Item name={[field.name, 'warehouseId']} label="Bodega" rules={[{ required: true }]}><Select aria-label={`Bodega ${field.name + 1}`} options={catalog?.warehouses.map(w => ({ value: w.id, label: w.name }))} /></Form.Item></td>
                <td><Form.Item name={[field.name, 'frequency']} label="Frecuencia" rules={[{ required: true }]}><Select aria-label={`Frecuencia ${field.name + 1}`} options={[{ value: 'Daily', label: 'Diaria' }, { value: 'Weekly', label: 'Semanal' }]} /></Form.Item></td>
                <td><Form.Item noStyle shouldUpdate>{() => form.getFieldValue(['rules', field.name, 'frequency']) === 'Weekly'
                  ? <Form.Item name={[field.name, 'weekDay']} label="Día semanal" rules={[{ required: true }]}><Select aria-label={`Dia semanal ${field.name + 1}`} options={days.map((label, value) => ({ label, value }))} /></Form.Item>
                  : <><span className="count-rule-not-applicable" aria-label={`Dia semanal no aplica al articulo ${field.name + 1}`}>-</span><Form.Item name={[field.name, 'weekDay']} hidden><Input /></Form.Item></>}</Form.Item></td>
                <td><Tooltip title="Quitar articulo"><Button aria-label={`Quitar articulo ${field.name + 1}`} icon={<DeleteOutlined />} danger onClick={() => remove(field.name)} /></Tooltip></td>
              </SortableCountRule>)}</tbody>
            </table>
          </div>
          </SortableContext>
          </DndContext>
          <Button onClick={() => add({ frequency: 'Daily', weekDay: 1 })} icon={<PlusOutlined />}>Agregar artículo</Button>
        </>}</Form.List>
        <Typography.Paragraph type="secondary" style={{ marginTop: 12 }}>Los artículos semanales siguen pendientes desde el día elegido hasta que se cuenten esa semana. Un artículo de una misma bodega tiene una sola área responsable.</Typography.Paragraph>
      </Form>
    </Modal>
  </div>;
}
