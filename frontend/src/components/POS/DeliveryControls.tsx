import { useRef, useState } from 'react';
import { App, Button, DatePicker, Form, Input, InputNumber, Modal, Select, Space, Typography } from 'antd';
import { CarOutlined, DollarOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { isAxiosError } from 'axios';
import type { CostCenterDto, CreateExpenseDto, ExpenseCategoryDto, OrderDto, PaymentMethodConfigDto, TaxRateDto } from '../../types';
import { cashApi, financeApi, posApi } from '../../services/api';
import { useAuth } from '../../context/useAuth';
import { PERMISSIONS } from '../../constants/permissions';
import { formatError } from '../../utils/errorHandler';
import { branchStartOfDayUtcIso } from '../../utils/branchTimeZone';

interface Props {
  order: OrderDto;
  locked: boolean;
  disabled?: boolean;
  onChanged: (order: OrderDto) => void;
}

export default function DeliveryControls({ order, locked, disabled, onChanged }: Props) {
  const { message } = App.useApp();
  const { hasPermission } = useAuth();
  const [mode, setMode] = useState<'charge' | 'expense' | null>(null);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [rates, setRates] = useState<TaxRateDto[]>([]);
  const [centers, setCenters] = useState<CostCenterDto[]>([]);
  const [categories, setCategories] = useState<ExpenseCategoryDto[]>([]);
  const [methods, setMethods] = useState<PaymentMethodConfigDto[]>([]);
  const [sessionId, setSessionId] = useState<string>();
  const [chargeForm] = Form.useForm<{ amount: number; taxRateId?: string }>();
  const [expenseForm] = Form.useForm<Omit<CreateExpenseDto, 'expenseDate'> & { expenseDate: dayjs.Dayjs }>();
  const chargeAmount = Form.useWatch('amount', chargeForm) ?? 0;
  const expenseMethod = Form.useWatch('paymentMethodConfigId', expenseForm);
  const cashExpense = methods.find(m => m.id === expenseMethod)?.isCash;

  if (order.type !== 'Delivery' || order.status === 'Cancelled') return null;

  const open = async (next: 'charge' | 'expense') => {
    setBusy(true);
    try {
      if (next === 'charge') {
        const available = (await posApi.getDeliveryTaxRates()).data.filter(t => t.percentage > 0
          && ['2', '4', '8', '10'].includes(t.sriCode));
        setRates(available);
        chargeForm.setFieldsValue({ amount: order.deliveryFee ?? 0,
          taxRateId: available.find(t => t.percentage === order.deliveryTaxPercentage)?.id
            ?? available.find(t => t.isDefault)?.id });
      } else {
        const [catalogs, session] = await Promise.all([
          financeApi.getExpenseCatalogs(), hasPermission(PERMISSIONS.billing.cashView)
            ? cashApi.getActiveSession().catch(error => {
              if (isAxiosError(error) && error.response?.status === 404) return null;
              throw error;
            }) : Promise.resolve(null),
        ]);
        setCenters(catalogs.data.costCenters);
        setCategories(catalogs.data.categories);
        setMethods(catalogs.data.paymentMethods.filter(m => m.purpose === 'Standard'));
        setSessionId(session?.data?.id);
        expenseForm.resetFields();
        expenseForm.setFieldsValue({ expenseDate: dayjs(), notes: `Motorizado - Orden #${order.number}` });
      }
      setMode(next);
    } catch (error) { message.error(formatError(error)); }
    finally { setBusy(false); }
  };

  const save = async () => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      if (mode === 'charge') {
        const values = await chargeForm.validateFields();
        onChanged((await posApi.updateDeliveryCharge(order.id, values.amount, values.taxRateId)).data);
        message.success('Domicilio actualizado');
      } else {
        const values = await expenseForm.validateFields();
        await financeApi.createExpense({ ...values, deliveryOrderId: order.id,
          expenseDate: branchStartOfDayUtcIso(values.expenseDate) ?? values.expenseDate.toISOString(),
          cashSessionId: cashExpense ? sessionId : undefined,
        });
        message.success('Pago al motorizado registrado en gastos');
      }
      setMode(null);
    } catch (error) {
      if (!(error && typeof error === 'object' && 'errorFields' in error)) message.error(formatError(error));
    } finally { saving.current = false; setBusy(false); }
  };

  return <>
    <Space wrap>
      {hasPermission(PERMISSIONS.pos.ordersUpdate) && !locked && <Button icon={<CarOutlined />}
        aria-label="Domicilio"
        disabled={disabled || busy} onClick={() => open('charge')}>Domicilio</Button>}
      {hasPermission(PERMISSIONS.finance.expensesCreate) && <Button icon={<DollarOutlined />}
        aria-label="Pago al motorizado"
        disabled={disabled || busy} onClick={() => open('expense')}>Pago al motorizado</Button>}
    </Space>
    <Modal title={mode === 'charge' ? 'Domicilio cobrado al cliente' : `Pago al motorizado - Orden #${order.number}`}
      open={mode !== null} onCancel={() => { if (!busy) setMode(null); }} onOk={save} confirmLoading={busy}
      okText="Guardar" cancelText="Cancelar" destroyOnHidden style={{ top: 24 }}
      okButtonProps={{ disabled: mode === 'expense' && !!cashExpense && !sessionId }}
      styles={{ body: { maxHeight: 'calc(100dvh - 180px)', overflowY: 'auto' } }}>
      {mode === 'charge' ? <Form form={chargeForm} layout="vertical" preserve>
        <Form.Item name="amount" label="Valor final del domicilio (IVA incluido)" rules={[{ required: true }]}>
          <InputNumber min={0} max={999999.99} precision={2} prefix="$" style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="taxRateId" label="IVA del domicilio" rules={[{ required: chargeAmount > 0 }]}>
          <Select options={rates.map(t => ({ value: t.id, label: `${t.name} (${t.percentage}%)` }))} />
        </Form.Item>
      </Form> : <Form form={expenseForm} layout="vertical">
        <Form.Item name="expenseDate" label="Fecha de pago" rules={[{ required: true }]}>
          <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="amount" label="Valor real pagado al motorizado" rules={[{ required: true }]}>
          <InputNumber min={0.01} precision={2} prefix="$" style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="costCenterId" label="Centro de costo" rules={[{ required: true }]}>
          <Select options={centers.map(c => ({ value: c.id, label: c.name }))} />
        </Form.Item>
        <Form.Item name="expenseCategoryId" label="Categoria del gasto" rules={[{ required: true }]}>
          <Select options={categories.map(c => ({ value: c.id, label: c.name }))} />
        </Form.Item>
        <Form.Item name="paymentMethodConfigId" label="Medio de pago" rules={[{ required: true }]}>
          <Select options={methods.map(m => ({ value: m.id, label: m.name }))} />
        </Form.Item>
        {cashExpense && <Typography.Text type={sessionId ? 'secondary' : 'danger'}>
          {sessionId ? 'Se descontara de tu caja abierta.' : 'Debes abrir tu caja para registrar el pago en efectivo.'}
        </Typography.Text>}
        <Form.Item name="supplierName" label="Motorizado / proveedor"><Input maxLength={200} /></Form.Item>
        <Form.Item name="documentNumber" label="Comprobante (opcional)"><Input maxLength={80} /></Form.Item>
        <Form.Item name="notes" label="Observaciones"><Input.TextArea maxLength={500} rows={2} /></Form.Item>
      </Form>}
    </Modal>
  </>;
}
