import { useEffect, useState } from 'react';
import { Alert, App, Checkbox, Descriptions, Form, Input, Modal, Spin } from 'antd';
import type { ElectronicDocumentDto, InvoiceAnnulmentPreview } from '../../types';
import { sriApi } from '../../services/api';
import { createIdempotencyKey } from '../../utils/idempotencyKey';

function errorMessage(error: unknown) {
  const data = (error as { response?: { data?: { message?: string } | string } })?.response?.data;
  return typeof data === 'string' ? data : data?.message ?? 'No se pudo registrar la anulacion. Intenta nuevamente.';
}

export default function InvoiceAnnulmentModal({ doc, onClose, onSuccess }: {
  doc: ElectronicDocumentDto; onClose: () => void; onSuccess: () => void;
}) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [requestId] = useState(createIdempotencyKey);
  const [preview, setPreview] = useState<InvoiceAnnulmentPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    sriApi.previewAnnulment(doc.id).then(response => {
      if (active) setPreview(response.data);
    }).catch(error => { if (active) setError(errorMessage(error)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [doc.id]);

  const submit = async () => {
    if (saving || !preview) return;
    const values = await form.validateFields().catch(() => null);
    if (!values) return;
    setSaving(true);
    setError(null);
    try {
      await sriApi.registerAnnulment(doc.id, { ...values, requestId });
      message.success('Anulacion registrada. Cobro revertido e inventario restituido.');
      onSuccess();
    } catch (error) { setError(errorMessage(error)); }
    finally { setSaving(false); }
  };

  return <Modal open title={`Registrar anulacion: ${doc.numeroFactura}`} width={600}
    onCancel={onClose} closable={!saving} maskClosable={!saving} keyboard={!saving}
    onOk={submit} okText="Registrar anulacion" cancelText="Cancelar"
    confirmLoading={saving} okButtonProps={{ danger: true, disabled: !preview || loading }}
    cancelButtonProps={{ disabled: saving }}>
    <Spin spinning={loading}>
      <Alert type="warning" showIcon title="La factura debe estar anulada previamente en el SRI."
        description="Se revertira el cobro de la caja original y se devolvera su consumo al inventario. No se modificara la factura de reemplazo ni se emitira un reembolso." style={{ marginBottom: 16 }} />
      {error && <Alert role="alert" type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
      {preview && <>
        <Descriptions size="small" column={1} style={{ marginBottom: 16 }}>
          <Descriptions.Item label="Pedido">#{doc.orderNumber}</Descriptions.Item>
          <Descriptions.Item label="Caja abierta">{preview.cashRegisterName}</Descriptions.Item>
          <Descriptions.Item label="Cobro a revertir">${preview.amount.toFixed(2)}</Descriptions.Item>
          {preview.methods.map((method, index) => <Descriptions.Item key={index} label={method.name}>${method.amount.toFixed(2)}</Descriptions.Item>)}
          <Descriptions.Item label="Consumos a restituir">{preview.stockMovementCount}</Descriptions.Item>
        </Descriptions>
        <Form form={form} layout="vertical" disabled={saving}>
          <Form.Item name="sriReference" label="Referencia de la anulacion en el SRI"
            rules={[{ required: true, whitespace: true, min: 3, max: 300, message: 'Ingresa la referencia de la confirmacion del SRI.' }]}>
            <Input maxLength={300} />
          </Form.Item>
          <Form.Item name="reason" label="Motivo" rules={[{ required: true, whitespace: true, min: 5, max: 500, message: 'Indica un motivo de 5 a 500 caracteres.' }]}>
            <Input.TextArea rows={3} maxLength={500} showCount />
          </Form.Item>
          <Form.Item name="sriAnnulmentConfirmed" valuePropName="checked"
            rules={[{ validator: (_, value) => value ? Promise.resolve() : Promise.reject(new Error('Confirma la anulacion y que este cobro no se recibio.')) }]}>
            <Checkbox>Confirmo que el SRI ya anulo esta factura y que este cobro no se recibio.</Checkbox>
          </Form.Item>
        </Form>
      </>}
    </Spin>
  </Modal>;
}
