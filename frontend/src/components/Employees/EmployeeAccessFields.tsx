import { useEffect, useState } from 'react';
import { Alert, Button, Form, Input, Select, Space, Tag, Typography } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import type { EmployeeAccessOptionsDto, EmployeeDto } from '../../types';
import { employeeApi } from '../../services/api';
import { useAuth } from '../../context/useAuth';

export default function EmployeeAccessFields({ linkedUser, editing }: {
  linkedUser: Pick<EmployeeDto, 'userId' | 'userEmail' | 'userIsActive' | 'userRoles'> | null;
  editing: boolean;
}) {
  const form = Form.useFormInstance();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('Admin.Users.Update');
  const canCreate = canManage && hasPermission('Admin.Users.Create');
  const action = Form.useWatch('accessAction', form);
  const active = Form.useWatch('isActive', form);
  const termination = Form.useWatch('terminationDate', form);
  const [options, setOptions] = useState<EmployeeAccessOptionsDto>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!canManage) return;
    let alive = true;
    setError(false);
    employeeApi.getAccessOptions().then(({ data }) => { if (alive) setOptions(data); })
      .catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [canManage, retry]);
  const leaving = editing && (active === false || !!termination);
  return <section aria-label="Acceso al ERP" style={{ marginBlock: 16 }}>
    <Typography.Title level={5}>Acceso al ERP</Typography.Title>
    {linkedUser?.userId ? <Space wrap style={{ marginBottom: 12 }}>
      <Typography.Text>{linkedUser.userEmail}</Typography.Text>
      <Tag color={linkedUser.userIsActive ? 'success' : 'default'}>{linkedUser.userIsActive ? 'Activo' : 'Inactivo'}</Tag>
      {linkedUser.userRoles?.map(role => <Tag key={role}>{role}</Tag>)}
    </Space> : <Typography.Paragraph type="secondary">Sin usuario vinculado</Typography.Paragraph>}
    {leaving ? (linkedUser?.userId ? <Alert type="warning" showIcon title="El usuario vinculado se inactivara y sus sesiones quedaran revocadas al guardar." /> : null)
      : canManage && <>
        {error && <Alert type="error" showIcon title="No se pudieron cargar usuarios y roles" style={{ marginBottom: 12 }}
          action={<Button icon={<ReloadOutlined />} onClick={() => setRetry(r => r + 1)}>Reintentar</Button>} />}
        <Form.Item name="accessAction" label="Accion de acceso">
          <Select aria-label="Accion de acceso" options={[
            { value: 'Keep', label: linkedUser?.userId ? 'Conservar acceso actual' : 'Sin acceso al ERP' },
            ...(linkedUser?.userId
              ? [{ value: linkedUser.userIsActive ? 'Deactivate' : 'Reactivate', label: linkedUser.userIsActive ? 'Inactivar usuario' : 'Reactivar usuario' }]
              : [...(canCreate ? [{ value: 'Create', label: 'Crear usuario' }] : []), { value: 'Link', label: 'Vincular usuario existente' }]),
          ]} onChange={value => {
            form.setFieldValue('accessPassword', undefined);
            if (value === 'Create' && !form.getFieldValue('accessEmail'))
              form.setFieldValue('accessEmail', form.getFieldValue('email'));
          }} />
        </Form.Item>
        {action === 'Create' && <>
          <Form.Item name="accessEmail" label="Correo de acceso" rules={[{ required: true }, { type: 'email' }]}>
            <Input autoComplete="off" />
          </Form.Item>
          <Form.Item name="accessPassword" label="Contrasena temporal" rules={[{ required: true }, { min: 8 }, { max: 128 }]}>
            <Input.Password autoComplete="new-password" />
          </Form.Item>
          <Form.Item name="accessRoles" label="Roles de acceso" rules={[{ required: true, type: 'array', min: 1 }]}>
            <Select mode="multiple" loading={!options && !error} options={options?.roles.map(r => ({ value: r.roleId, label: r.roleName }))} />
          </Form.Item>
          <Typography.Paragraph type="secondary">Debe cambiar la contrasena temporal en su primer ingreso.</Typography.Paragraph>
        </>}
        {action === 'Link' && <Form.Item name="accessUserId" label="Usuario existente" rules={[{ required: true }]}>
          <Select showSearch optionFilterProp="label" loading={!options && !error} options={options?.users.map(u => ({
            value: u.id, label: `${u.firstName} ${u.lastName} - ${u.email} (${u.isActive ? 'Activo' : 'Inactivo'})${u.roles.length ? ` - ${u.roles.join(', ')}` : ''}`,
          }))} />
        </Form.Item>}
      </>}
  </section>;
}
