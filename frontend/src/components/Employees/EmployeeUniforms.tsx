import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, App, Button, Checkbox, Col, DatePicker, Empty, Form, Input, InputNumber, Modal, Row, Select, Space, Statistic, Switch, Table, Tag, Tooltip, Typography } from 'antd';
import { DownloadOutlined, MinusCircleOutlined, PlusOutlined, ReloadOutlined, RollbackOutlined, StopOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { useAuth } from '../../context/useAuth';
import { PERMISSIONS } from '../../constants/permissions';
import { employeeApi } from '../../services/api';
import type { EmployeeUniformHistory, UniformDeliveryInput, UniformItem, UniformItemInput, UniformReturnInput } from '../../types/employeeUniforms';
import { UNIFORM_CONDITION_LABELS, UNIFORM_USAGE_LABELS } from '../../types/employeeUniforms';
import { createIdempotencyKey } from '../../utils/idempotencyKey';
import { formatError } from '../../utils/errorHandler';
import { formatBranchDateTime, getStoredBranchTimeZone } from '../../utils/branchTimeZone';
import { downloadUniformDelivery } from '../../utils/uniformDeliveryPdf';

type Operation = { kind: 'delivery'; data: UniformDeliveryInput }
  | { kind: 'return'; itemId: string; data: UniformReturnInput }
  | { kind: 'cancel'; deliveryId: string; reason: string };
const usageOptions = Object.entries(UNIFORM_USAGE_LABELS).map(([value, label]) => ({ value, label }));
const conditionOptions = Object.entries(UNIFORM_CONDITION_LABELS).map(([value, label]) => ({ value, label }));
const today = () => dayjs().tz(getStoredBranchTimeZone());
const date = (value: string) => dayjs(value).format('DD/MM/YYYY');
const freshItem = (): UniformItemInput => ({ garment: '', quantity: 1, usageState: 'New', condition: 'Excellent', requiresReturn: true });

function readPending(key: string): { operation: Operation | null; error: string } {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return { operation: null, error: '' };
    const value = JSON.parse(raw) as Operation;
    if (!value || !['delivery', 'return', 'cancel'].includes(value.kind)
      || (value.kind !== 'cancel' && !value.data?.requestId)
      || (value.kind === 'delivery' && !Array.isArray(value.data.items))
      || (value.kind === 'return' && !value.itemId) || (value.kind === 'cancel' && !value.deliveryId)) throw new Error();
    return { operation: value, error: '' };
  } catch { return { operation: null, error: 'No se puede leer el registro pendiente de este navegador. Revisa el historial antes de registrar otra operacion.' }; }
}

export default function EmployeeUniforms({ employeeId, onPendingChanged }: { employeeId: string; onPendingChanged?: (quantity: number) => void }) {
  const { message } = App.useApp();
  const { user, branchId, hasPermission } = useAuth();
  const canManage = hasPermission(PERMISSIONS.rrhh.employeesUpdate);
  const canView = hasPermission(PERMISSIONS.rrhh.employeesView);
  const key = `grimorio:employee-uniforms:${branchId}:${user?.userId ?? 'session'}:${employeeId}`;
  const [initial] = useState(() => readPending(key));
  const [pending, setPending] = useState<Operation | null>(initial.operation);
  const [history, setHistory] = useState<EmployeeUniformHistory | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [onlyHeld, setOnlyHeld] = useState(false);
  const [mode, setMode] = useState<Operation['kind'] | null>(canManage ? initial.operation?.kind ?? null : null);
  const [item, setItem] = useState<UniformItem | null>(null);
  const [deliveryId, setDeliveryId] = useState('');
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const [deliveryForm] = Form.useForm<{ deliveryDate: Dayjs; notes?: string; items: UniformItemInput[] }>();
  const [returnForm] = Form.useForm<Omit<UniformReturnInput, 'requestId' | 'returnDate'> & { returnDate: Dayjs }>();
  const [cancelForm] = Form.useForm<{ reason: string }>();
  const load = useCallback(async () => {
    if (!canView) return;
    setLoading(true);
    try { setHistory((await employeeApi.getUniforms(employeeId)).data); setError(''); }
    catch (e) { setError(formatError(e)); }
    finally { setLoading(false); }
  }, [employeeId, canView]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (history) onPendingChanged?.(history.pendingReturnQuantity); }, [history, onPendingChanged]);
  useEffect(() => {
    if (pending?.kind === 'delivery') deliveryForm.setFieldsValue({ ...pending.data, deliveryDate: dayjs(pending.data.deliveryDate) });
    if (pending?.kind === 'return') returnForm.setFieldsValue({ ...pending.data, returnDate: dayjs(pending.data.returnDate) });
    if (pending?.kind === 'cancel') cancelForm.setFieldsValue({ reason: pending.reason });
  }, [pending, mode, deliveryForm, returnForm, cancelForm]);

  const submit = async () => {
    if (inFlight.current || !canManage || initial.error) return;
    inFlight.current = true; setSaving(true);
    try {
      let operation = pending;
      if (!operation) {
        if (mode === 'delivery') {
          const values = await deliveryForm.validateFields();
          operation = { kind: 'delivery', data: { ...values, requestId: createIdempotencyKey(), deliveryDate: values.deliveryDate.format('YYYY-MM-DD') } };
        } else if (mode === 'return' && item) {
          const values = await returnForm.validateFields();
          operation = { kind: 'return', itemId: item.id, data: { ...values, requestId: createIdempotencyKey(), returnDate: values.returnDate.format('YYYY-MM-DD') } };
        } else {
          const values = await cancelForm.validateFields();
          operation = { kind: 'cancel', deliveryId, reason: values.reason };
        }
        localStorage.setItem(key, JSON.stringify(operation));
        setPending(operation);
      }
      if (operation.kind === 'delivery') await employeeApi.deliverUniforms(employeeId, operation.data);
      if (operation.kind === 'return') await employeeApi.returnUniform(employeeId, operation.itemId, operation.data);
      if (operation.kind === 'cancel') await employeeApi.cancelUniformDelivery(employeeId, operation.deliveryId, operation.reason);
      localStorage.removeItem(key); setPending(null); setMode(null);
      message.success(operation.kind === 'return' ? 'Devolucion registrada' : operation.kind === 'cancel' ? 'Entrega anulada' : 'Entrega registrada');
      await load();
    } catch (e) {
      if (e && typeof e === 'object' && 'errorFields' in e) return;
      const status = (e as { response?: { status?: number } }).response?.status;
      if (status && [400, 403, 404].includes(status)) { localStorage.removeItem(key); setPending(null); }
      message.error(formatError(e));
    } finally { inFlight.current = false; setSaving(false); }
  };
  if (!canView) return null;
  const deliveries = (history?.deliveries ?? []).filter(d => !onlyHeld || (!d.cancelledAt && d.items.some(i => i.remainingQuantity > 0)));
  const selectedItem = item ?? history?.deliveries.flatMap(d => d.items).find(i => pending?.kind === 'return' && i.id === pending.itemId);
  return <div>
    <Row gutter={[16, 12]} style={{ padding: '12px 0 20px', borderBottom: '1px solid #eee' }}>
      {[
        ['Entregadas', history?.deliveredQuantity], ['Devueltas', history?.returnedQuantity],
        ['En poder del empleado', history?.inPossessionQuantity], ['Pendientes de devolucion', history?.pendingReturnQuantity],
      ].map(([title, value]) => <Col xs={12} lg={6} key={String(title)}><Statistic title={title} value={value ?? 0} /></Col>)}
    </Row>
    <Space wrap style={{ margin: '16px 0', width: '100%', justifyContent: 'space-between' }}>
      <Checkbox checked={onlyHeld} onChange={e => setOnlyHeld(e.target.checked)}>Solo prendas en poder del empleado</Checkbox>
      <Space>
        <Tooltip title="Actualizar uniformes"><Button aria-label="Actualizar uniformes" icon={<ReloadOutlined />} loading={loading} onClick={() => void load()} /></Tooltip>
        {canManage && <Button type="primary" aria-label="Nueva entrega" icon={<PlusOutlined />} disabled={!history?.employeeIsActive || !!pending || !!initial.error || loading}
          onClick={() => { deliveryForm.resetFields(); deliveryForm.setFieldsValue({ deliveryDate: today(), items: [freshItem()] }); setMode('delivery'); }}>Nueva entrega</Button>}
      </Space>
    </Space>
    {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 12 }} />}
    {initial.error && <Alert type="error" showIcon title={initial.error} />}
    {pending && canManage && <Alert type="warning" showIcon title="Hay un registro pendiente de verificar. No ingreses otra operacion."
      action={<Button onClick={() => setMode(pending.kind)}>Verificar</Button>} style={{ marginBottom: 12 }} />}
    {history && !history.employeeIsActive && <Alert type="info" showIcon style={{ marginBottom: 12 }}
      title={`Empleado inactivo. Pendientes de devolucion: ${history.pendingReturnQuantity}. Puedes registrar devoluciones.`} />}
    {!loading && !deliveries.length && !error && <Empty description={onlyHeld ? 'Sin prendas en poder del empleado' : 'Sin entregas registradas'} />}
    {deliveries.map(delivery => <section key={delivery.id} aria-label={`Entrega ${delivery.id}`} style={{ padding: '16px 0', borderBottom: '1px solid #ddd' }}>
      <Space wrap style={{ width: '100%', justifyContent: 'space-between', marginBottom: 8 }}>
        <Space wrap><Typography.Text strong>Entrega del {date(delivery.deliveryDate)}</Typography.Text>
          <Typography.Text type="secondary">{delivery.deliveredByName}</Typography.Text>
          {delivery.cancelledAt && <Tag color="red">Anulada</Tag>}</Space>
        <Space>
          <Tooltip title="Descargar acta de entrega"><Button aria-label="Descargar acta de entrega" icon={<DownloadOutlined />}
            onClick={() => void downloadUniformDelivery(delivery, history?.branchName ?? '').catch(e => message.error(formatError(e)))} /></Tooltip>
          {canManage && !delivery.cancelledAt && !delivery.items.some(i => i.returns.length) && <Tooltip title="Anular entrega">
            <Button aria-label="Anular entrega" danger icon={<StopOutlined />} disabled={!!pending || saving}
              onClick={() => { setDeliveryId(delivery.id); cancelForm.resetFields(); setMode('cancel'); }} /></Tooltip>}
        </Space>
      </Space>
      {delivery.notes && <Typography.Paragraph style={{ overflowWrap: 'anywhere' }}>{delivery.notes}</Typography.Paragraph>}
      {delivery.cancelledAt && <Alert type="info" title={`${delivery.cancellationReason} - ${delivery.cancelledByName} - ${formatBranchDateTime(delivery.cancelledAt)}`} style={{ marginBottom: 8 }} />}
      <Table size="small" rowKey="id" tableLayout="fixed" pagination={false}
        dataSource={delivery.items.filter(i => !onlyHeld || i.remainingQuantity > 0)} columns={[
          { title: 'Prenda / condicion de entrega', key: 'garment', render: (_, row: UniformItem) => <div style={{ overflowWrap: 'anywhere' }}>
            <Typography.Text strong>{row.garment}{row.size ? ` (${row.size})` : ''}</Typography.Text>
            <div>{UNIFORM_USAGE_LABELS[row.usageState]} · {UNIFORM_CONDITION_LABELS[row.condition]}</div>
            <Typography.Text type="secondary">{row.requiresReturn ? 'Debe devolver' : 'Sin requisito de devolucion'}</Typography.Text>
            {row.notes && <div>{row.notes}</div>}
            {row.returns.length > 0 && <details><summary>Devoluciones ({row.returnedQuantity})</summary>
              {row.returns.map(r => <div key={r.id} style={{ padding: '6px 0' }}>{date(r.returnDate)}: {r.quantity} · {UNIFORM_USAGE_LABELS[r.usageState]} · {UNIFORM_CONDITION_LABELS[r.condition]}
                <div>{r.receivedByName}{r.notes ? ` - ${r.notes}` : ''}</div></div>)}
            </details>}
          </div> },
          { title: 'Entrega', width: 78, dataIndex: 'quantity', align: 'right' },
          { title: 'En poder', width: 70, dataIndex: 'remainingQuantity', align: 'right' },
          { title: '', key: 'actions', width: 48, render: (_, row: UniformItem) => canManage && !delivery.cancelledAt && row.remainingQuantity > 0
            ? <Tooltip title="Registrar devolucion"><Button aria-label={`Devolver ${row.garment}`} size="small" icon={<RollbackOutlined />} disabled={!!pending || saving}
              onClick={() => { setItem(row); returnForm.resetFields(); returnForm.setFieldsValue({ returnDate: today(), quantity: row.remainingQuantity, usageState: 'Used', condition: 'Good' }); setMode('return'); }} /></Tooltip> : null },
        ]} />
    </section>)}
    <Modal title={mode === 'delivery' ? 'Nueva entrega de uniformes' : mode === 'return' ? `Devolver ${selectedItem?.garment ?? 'prenda'}` : 'Anular entrega'}
      open={mode !== null} onCancel={() => { if (!saving) setMode(null); }} onOk={() => void submit()} confirmLoading={saving}
      okText={pending ? 'Verificar / reintentar' : 'Registrar'} cancelText="Cerrar" width={mode === 'delivery' ? 800 : 520}
      style={{ top: 24 }} styles={{ body: { maxHeight: 'calc(100dvh - 180px)', overflowY: 'auto' } }}>
      {pending && <Alert type="warning" showIcon title="Se conservaran los mismos datos e identificador al reintentar." style={{ marginBottom: 16 }} />}
      {mode === 'delivery' && <Form name="uniform_delivery" component="div" form={deliveryForm} layout="vertical" disabled={saving || !!pending}>
        <Form.Item name="deliveryDate" label="Fecha de entrega" rules={[{ required: true }]}><DatePicker format="DD/MM/YYYY" disabledDate={d => d.isAfter(today(), 'day')} /></Form.Item>
        <Form.List name="items" rules={[{ validator: async (_, value) => { if (!value?.length) throw new Error('Agrega al menos una prenda'); } }]}>
          {(fields, { add, remove }, { errors }) => <>
            {fields.map(field => <section key={field.key} style={{ padding: '12px 0', borderBottom: '1px solid #ddd', marginBottom: 12 }}>
              <Row gutter={12}>
                <Col xs={24} sm={12}><Form.Item name={[field.name, 'garment']} label="Prenda" rules={[{ required: true, whitespace: true, max: 150 }]}><Input maxLength={150} /></Form.Item></Col>
                <Col xs={12} sm={4}><Form.Item name={[field.name, 'size']} label="Talla"><Input maxLength={30} /></Form.Item></Col>
                <Col xs={12} sm={4}><Form.Item name={[field.name, 'quantity']} label="Cantidad" rules={[{ required: true }]}><InputNumber min={1} max={1000} precision={0} style={{ width: '100%' }} /></Form.Item></Col>
                <Col xs={24} sm={4}><Tooltip title="Quitar prenda"><Button aria-label={`Quitar prenda ${field.name + 1}`} icon={<MinusCircleOutlined />} danger disabled={!!pending || saving} onClick={() => remove(field.name)} /></Tooltip></Col>
                <Col xs={12} sm={8}><Form.Item name={[field.name, 'usageState']} label="Estado" rules={[{ required: true }]}><Select options={usageOptions} /></Form.Item></Col>
                <Col xs={12} sm={8}><Form.Item name={[field.name, 'condition']} label="Condicion" rules={[{ required: true }]}><Select options={conditionOptions} /></Form.Item></Col>
                <Col xs={24} sm={8}><Form.Item name={[field.name, 'requiresReturn']} label="Debe devolver" valuePropName="checked"><Switch /></Form.Item></Col>
                <Col span={24}><Form.Item name={[field.name, 'notes']} label="Observaciones de la prenda"><Input maxLength={500} /></Form.Item></Col>
              </Row>
            </section>)}
            <Form.ErrorList errors={errors} /><Button aria-label="Agregar prenda" icon={<PlusOutlined />} disabled={fields.length >= 30 || !!pending || saving} onClick={() => add(freshItem())}>Agregar prenda</Button>
          </>}
        </Form.List>
        <Form.Item name="notes" label="Observaciones de la entrega" style={{ marginTop: 16 }}><Input.TextArea rows={2} maxLength={1000} /></Form.Item>
      </Form>}
      {mode === 'return' && <Form name="uniform_return" component="div" form={returnForm} layout="vertical" disabled={saving || !!pending}>
        <Form.Item name="returnDate" label="Fecha de devolucion" rules={[{ required: true }]}><DatePicker format="DD/MM/YYYY" disabledDate={d => d.isAfter(today(), 'day')} /></Form.Item>
        <Form.Item name="quantity" label="Cantidad devuelta" rules={[{ required: true }]}><InputNumber min={1} max={selectedItem?.remainingQuantity ?? 1000} precision={0} /></Form.Item>
        <Form.Item name="usageState" label="Estado al devolver" rules={[{ required: true }]}><Select options={usageOptions} /></Form.Item>
        <Form.Item name="condition" label="Condicion al devolver" rules={[{ required: true }]}><Select options={conditionOptions} /></Form.Item>
        <Form.Item name="notes" label="Observaciones de devolucion"><Input.TextArea rows={3} maxLength={500} /></Form.Item>
      </Form>}
      {mode === 'cancel' && <Form name="uniform_cancel" component="div" form={cancelForm} layout="vertical" disabled={saving || !!pending}>
        <Form.Item name="reason" label="Motivo de anulacion" rules={[{ required: true, whitespace: true, min: 5, max: 500 }]}><Input.TextArea rows={3} maxLength={500} /></Form.Item>
      </Form>}
    </Modal>
  </div>;
}
