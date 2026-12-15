import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, App, Button, Checkbox, Col, Collapse, DatePicker, Descriptions, Empty, Form, Grid, Input, InputNumber, Modal, Row, Select, Space, Switch, Table, Tabs, Tag, TimePicker, Tooltip, Typography } from 'antd';
import { CameraOutlined, DeleteOutlined, EditOutlined, EyeOutlined, PlusOutlined, ReloadOutlined, SwapOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { responsibilityApi } from '../../services/responsibilityApi';
import type { ResponsibilityPendingChange } from '../../services/responsibilityApi';
import type { ResponsibilityActivity, ResponsibilityAssignment, ResponsibilityCatalog, ResponsibilityDay, ResponsibilityNamed, ResponsibilityTask } from '../../services/responsibilityApi';
import { useAuth } from '../../context/useAuth';
import { PERMISSIONS } from '../../constants/permissions';
import { formatError } from '../../utils/errorHandler';
import { formatBranchDateTime, toBranchDayjs } from '../../utils/branchTimeZone';
import '../Personal/Personal.css';
import './ResponsibilitiesModule.css';

const frequencies = [{ value: 'Daily', label: 'Diaria' }, { value: 'Weekly', label: 'Semanal (días seleccionados)' },
  { value: 'Fortnightly', label: 'Quincenal (cada 14 días desde la fecha inicial)' }, { value: 'Monthly', label: 'Mensual' }, { value: 'EveryNDays', label: 'Cada N días' }];
const stages = [{ value: 'Opening', label: 'Inicio del turno' }, { value: 'DuringShift', label: 'Durante el turno' }, { value: 'Closing', label: 'Cierre del turno' }];
const photos = [{ value: 'None', label: 'Sin foto obligatoria' }, { value: 'After', label: 'Foto al terminar' }, { value: 'BeforeAndAfter', label: 'Fotos antes y después' }];
const states: Record<string, [string, string]> = { Pending: ['gold', 'Pendiente'], Overdue: ['red', 'Vencida'], Completed: ['green', 'Realizada'], CompletedWithIssue: ['orange', 'Revisada con novedad'] };
type Kind = 'areas' | 'positions' | 'tasks' | 'assignments';
type Editable = ResponsibilityNamed | ResponsibilityTask | ResponsibilityAssignment;
type EditorValues = Partial<ResponsibilityTask & ResponsibilityAssignment & ResponsibilityNamed> & { period?: [Dayjs, Dayjs]; anchor?: Dayjs; shiftStart?: Dayjs };
const emptyCatalog: ResponsibilityCatalog = { areas: [], positions: [], tasks: [], assignments: [], employees: [], workRoles: [] };
const editorNames: Record<Kind, [string, string]> = {
  areas: ['Nueva área', 'Editar área'], positions: ['Nuevo puesto', 'Editar puesto'],
  tasks: ['Nueva tarea', 'Editar tarea'], assignments: ['Nueva rotación', 'Editar rotación'],
};
const views = [
  { value: 'day', label: 'Jornadas y evidencias' }, { value: 'areas', label: 'Áreas' },
  { value: 'positions', label: 'Puestos operativos' }, { value: 'tasks', label: 'Tareas y frecuencias' },
  { value: 'assignments', label: 'Rotaciones manuales' },
];
const formatDate = (value: string) => dayjs(value).format('DD/MM/YYYY');
const matchesSearch = (search: string, ...values: string[]) => {
  const normalize = (value: string) => value.toLocaleLowerCase('es').normalize('NFD').replace(/\p{Diacritic}/gu, '');
  return normalize(values.join(' ')).includes(normalize(search.trim()));
};
const activeTag = (active: boolean) => <Tag color={active ? 'success' : 'default'}>{active ? 'Activo' : 'Inactivo'}</Tag>;
const tableOptions = {
  className: 'personal-table',
  size: 'small',
  tableLayout: 'fixed',
  rowKey: 'id',
  pagination: { defaultPageSize: 10, hideOnSinglePage: true },
} as const;

export default function ResponsibilitiesModule() {
  const { message } = App.useApp();
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PERMISSIONS.operations.responsibilitiesManage);
  const screens = Grid.useBreakpoint();
  const [catalog, setCatalog] = useState<ResponsibilityCatalog>(emptyCatalog);
  const [date, setDate] = useState(() => toBranchDayjs(Date.now())!.format('YYYY-MM-DD'));
  const [day, setDay] = useState<ResponsibilityDay>();
  const [tab, setTab] = useState('day');
  const [queries, setQueries] = useState<Record<string, string>>({});
  const [areaFilter, setAreaFilter] = useState<string>();
  const [statusFilter, setStatusFilter] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  const loadVersion = useRef(0);
  const [saving, setSaving] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [pendingReview, setPendingReview] = useState<{ date: string; changes: ResponsibilityPendingChange[] }>();
  const [editor, setEditor] = useState<{ kind: Kind; value?: Editable }>();
  const [detail, setDetail] = useState<ResponsibilityActivity>();
  const [transfer, setTransfer] = useState<ResponsibilityActivity>();
  const [image, setImage] = useState<string>();
  const [form] = Form.useForm<EditorValues>();
  const [transferForm] = Form.useForm<{ employeeId: string; reason: string; includeShiftPending?: boolean }>();
  const stage = Form.useWatch('stage', form);
  const frequency = Form.useWatch('frequency', form);
  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    setLoading(true);
    setLoadError(undefined);
    try {
      const [config, sheet] = await Promise.all([responsibilityApi.catalog(), responsibilityApi.day(date)]);
      if (version === loadVersion.current) { setCatalog(config.data); setDay(sheet.data); }
    } catch (error) {
      if (version === loadVersion.current) setLoadError(formatError(error));
    } finally { if (version === loadVersion.current) setLoading(false); }
  }, [date]);
  useEffect(() => { void load(); return () => { ++loadVersion.current; }; }, [load]);
  useEffect(() => () => { if (image) URL.revokeObjectURL(image); }, [image]);
  const names = (kind: 'areas' | 'positions', id: string) => catalog[kind].find(x => x.id === id)?.name ?? id;
  const employeeName = (id: string) => catalog.employees.find(x => x.id === id)?.name ?? id;
  const assignmentLabel = (position: ResponsibilityNamed) => {
    if (!position.workRoleId) return 'Por rotación';
    const role = catalog.workRoles.find(x => x.id === position.workRoleId);
    return `${role ? `${role.areaName} / ${role.name}` : 'Rol no disponible'} · ${position.roleSlot ? `Casillero #${position.roleSlot}` : 'Todos los casilleros'}`;
  };
  const openEditor = (kind: Kind, value?: Editable) => {
    form.resetFields();
    const task = value as ResponsibilityTask | undefined;
    const assignment = value as ResponsibilityAssignment | undefined;
    form.setFieldsValue({ frequency: 'Daily', stage: 'Opening', photoMode: 'After', daysOfWeekMask: 127,
      everyNDays: 1, windowMinutes: 30, isActive: true, checklist: [], ...value,
      anchor: dayjs(task?.anchorDate ?? date),
      period: [dayjs(assignment?.fromDate ?? date), dayjs(assignment?.toDate ?? date).add(assignment ? 0 : 6, 'day')],
      shiftStart: dayjs(`2000-01-01T${assignment?.shiftStartTime ?? '10:00:00'}`) });
    setEditor({ kind, value });
  };
  const save = async (values: EditorValues) => {
    if (!editor || saving) return;
    setSaving(true);
    try {
      const id = editor.value?.id;
      if (editor.kind === 'areas' || editor.kind === 'positions') await responsibilityApi.saveNamed(editor.kind, {
        id, name: values.name, isActive: values.isActive,
        workRoleId: values.workRoleId ?? null, roleSlot: values.workRoleId ? values.roleSlot ?? null : null,
      });
      if (editor.kind === 'tasks') await responsibilityApi.saveTask({ ...values, id, anchorDate: values.anchor!.format('YYYY-MM-DD'),
        intervalMinutes: values.stage === 'DuringShift' ? values.intervalMinutes : null });
      if (editor.kind === 'assignments') await responsibilityApi.saveAssignment({ id, positionId: values.positionId, employeeId: values.employeeId,
        fromDate: values.period![0].format('YYYY-MM-DD'), toDate: values.period![1].format('YYYY-MM-DD'), shiftStartTime: values.shiftStart!.format('HH:mm:ss'), isActive: values.isActive });
      setEditor(undefined); message.success('Configuración guardada. Las actividades ya generadas conservan su historial.'); await load();
    } catch (error) { message.error(formatError(error)); }
    finally { setSaving(false); }
  };
  const showImage = async (id: string) => {
    try { const response = await responsibilityApi.evidence(id); setImage(URL.createObjectURL(response.data)); }
    catch (error) { message.error(formatError(error)); }
  };
  const transferActivity = async (values: { employeeId: string; reason: string; includeShiftPending?: boolean }) => {
    if (!transfer || saving) return;
    setSaving(true);
    try { await responsibilityApi.transfer(transfer.id, values.employeeId, values.reason, values.includeShiftPending); setTransfer(undefined); await load(); message.success('Reemplazo registrado en el historial.'); }
    catch (error) { message.error(formatError(error)); }
    finally { setSaving(false); }
  };
  const searchInput = (key: string, label: string, placeholder: string) => (
    <Input.Search aria-label={label} placeholder={placeholder} allowClear value={queries[key] ?? ''}
      onChange={event => setQueries(previous => ({ ...previous, [key]: event.target.value }))} />
  );
  const emptyText = (filtered: boolean, text: string) =>
    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={filtered ? 'No hay resultados para estos filtros' : text} />;
  const editButton = (kind: Kind, row: Editable, label: string) => (
    <Tooltip title="Editar"><Button aria-label={`Editar ${label}`} icon={<EditOutlined />} onClick={() => openEditor(kind, row)} /></Tooltip>
  );
  const configToolbar = (kind: Kind, label: string, placeholder: string) => (
    <div className="personal-toolbar">
      {canManage && <Button type="primary" icon={<PlusOutlined />} onClick={() => openEditor(kind)}>{editorNames[kind][0]}</Button>}
      {searchInput(kind, label, placeholder)}
    </div>
  );
  const namedTable = (kind: 'areas' | 'positions') => <>
    {configToolbar(kind, kind === 'areas' ? 'Buscar áreas' : 'Buscar puestos', kind === 'areas' ? 'Nombre del área' : 'Puesto o rol de Horarios')}
    <Table<ResponsibilityNamed> {...tableOptions} loading={loading}
      dataSource={catalog[kind].filter(row => matchesSearch(queries[kind] ?? '', row.name, kind === 'positions' ? assignmentLabel(row) : ''))}
      locale={{ emptyText: emptyText(Boolean(queries[kind]?.trim()), kind === 'areas' ? 'No hay áreas registradas' : 'No hay puestos registrados') }}
      columns={[
        { title: 'Nombre', render: (_, row) => <><span className="personal-name">{row.name}</span>
          {!screens.lg && kind === 'positions' && <span className="personal-meta">{assignmentLabel(row)}</span>}</> },
        ...(kind === 'positions' && screens.lg ? [{ title: 'Asignación', render: (_: unknown, row: ResponsibilityNamed) => assignmentLabel(row) }] : []),
        { title: 'Estado', width: 88, render: (_, row) => activeTag(row.isActive) },
        ...(canManage ? [{ title: 'Acciones', width: 76, render: (_: unknown, row: ResponsibilityNamed) => <div className="personal-actions">{editButton(kind, row, row.name)}</div> }] : []),
      ]} />
  </>;
  const currentDay = day?.workDate === date ? day : undefined;
  const isToday = date === toBranchDayjs(Date.now())!.format('YYYY-MM-DD');
  const previewPending = async () => {
    setReviewing(true);
    try {
      const { data } = await responsibilityApi.previewPending(date);
      setPendingReview({ date, changes: data });
    } catch (error) { message.error(formatError(error)); }
    finally { setReviewing(false); }
  };
  const refreshPending = async () => {
    if (!pendingReview || saving) return;
    setSaving(true);
    try {
      const { data } = await responsibilityApi.refreshPending(pendingReview.date,
        pendingReview.changes.map(({ retireId, keepId }) => ({ retireId, keepId })));
      setPendingReview(undefined);
      message.success(data.retired === 1 ? 'Se retiró 1 pendiente obsoleta.' : `Se retiraron ${data.retired} pendientes obsoletas.`);
      await load();
    } catch (error) { message.error(formatError(error)); setPendingReview(undefined); }
    finally { setSaving(false); }
  };
  const activities = currentDay?.activities ?? [];
  const activityRows = activities.filter(row => (!areaFilter || row.areaName === areaFilter) &&
    (!statusFilter || row.status === statusFilter) &&
    matchesSearch(queries.day ?? '', row.taskName, row.employeeName, row.positionName, row.areaName));
  const areaOptions = Array.from(new Set([...catalog.areas.map(area => area.name), ...activities.map(row => row.areaName)]))
    .sort((a, b) => a.localeCompare(b, 'es')).map(value => ({ value, label: value }));
  const clockTime = (value: string) => toBranchDayjs(value)?.format('HH:mm') ?? '-';
  return <section className="responsibilities" aria-labelledby="responsibilities-title">
    <header className="responsibilities-heading">
      <Typography.Title id="responsibilities-title" level={4}>Responsabilidades operativas</Typography.Title>
      <Tooltip title="Actualizar"><Button aria-label="Actualizar responsabilidades" icon={<ReloadOutlined />} loading={loading} onClick={() => void load()} /></Tooltip>
    </header>
    {loadError && <Alert className="responsibilities-error" type="error" showIcon title={loadError}
      action={<Button size="small" onClick={() => void load()}>Reintentar</Button>} />}
    <Tabs activeKey={tab} onChange={setTab} renderTabBar={screens.md ? undefined : () =>
      <Select className="responsibilities-view" aria-label="Vista de responsabilidades" value={tab} onChange={setTab} options={views} />} items={[
      { key: 'day', label: 'Jornadas y evidencias', children: <>
        <div className="responsibilities-metrics" aria-label="Resumen de la jornada">
          {[['Actividades', undefined], ['Pendientes', 'Pending'], ['Vencidas', 'Overdue'], ['Realizadas', 'Completed'], ['Con novedades', 'CompletedWithIssue']].map(([label, status]) => (
            <button type="button" key={label} aria-pressed={statusFilter === status} className="responsibilities-metric"
              data-status={status} onClick={() => setStatusFilter(statusFilter === status ? undefined : status)}>
              <span>{label}</span><strong>{currentDay ? (status ? activities.filter(row => row.status === status).length : activities.length) : '-'}</strong>
            </button>
          ))}
        </div>
        <div className="personal-toolbar responsibilities-filters">
          <DatePicker aria-label="Fecha de la jornada" allowClear={false} value={dayjs(date)} format="DD/MM/YYYY"
            onChange={value => { if (value) setDate(value.format('YYYY-MM-DD')); }} />
          <Select aria-label="Filtrar por área" placeholder="Todas las áreas" allowClear showSearch optionFilterProp="label"
            value={areaFilter} onChange={setAreaFilter} options={areaOptions} />
          {searchInput('day', 'Buscar actividades', 'Actividad, responsable o puesto')}
          {(statusFilter || areaFilter || queries.day) && <Button type="text" onClick={() => {
            setStatusFilter(undefined); setAreaFilter(undefined); setQueries(previous => ({ ...previous, day: '' }));
          }}>Limpiar filtros</Button>}
        </div>
        {canManage && isToday && <div className="personal-toolbar">
          <Button icon={<ReloadOutlined />} disabled={!currentDay || loading} loading={reviewing} onClick={() => void previewPending()}>
            Actualizar tareas pendientes
          </Button>
        </div>}
        {!!currentDay?.warnings.length && <Collapse className="responsibilities-warnings" size="small" items={[{
          key: 'warnings', label: <Space wrap><Tag color="warning">{currentDay.warnings.length}</Tag>Avisos de la jornada</Space>,
          children: <div className="responsibilities-warning-list">{currentDay.warnings.map((warning, i) =>
            <Alert key={i} showIcon type="warning" title={warning.positionName} description={warning.message} />)}</div>,
        }]} />}
        <Table<ResponsibilityActivity> {...tableOptions} loading={loading} dataSource={activityRows}
          locale={{ emptyText: emptyText(Boolean(activities.length), 'No hay actividades para esta fecha') }}
          columns={[
            { title: 'Actividad', render: (_, row) => <>
              <span className="personal-name">{row.taskName}</span><span className="personal-meta">{row.areaName} · {row.positionName}</span>
              {!screens.lg && <><span className="personal-meta">{row.employeeName} · {clockTime(row.availableAtUtc)} a {clockTime(row.dueAtUtc)}</span>
                <Tag color={states[row.status]?.[0]}>{states[row.status]?.[1] ?? row.status}</Tag></>}
            </> },
            { title: 'Responsable', dataIndex: 'employeeName', responsive: ['lg'] },
            { title: 'Horario', width: 118, responsive: ['lg'], render: (_, row) => `${clockTime(row.availableAtUtc)} – ${clockTime(row.dueAtUtc)}` },
            { title: 'Estado', width: 142, responsive: ['lg'], render: (_, row) => <Tag color={states[row.status]?.[0]}>{states[row.status]?.[1] ?? row.status}</Tag> },
            { title: 'Acciones', width: 110, render: (_, row) => <div className="personal-actions">
              <Tooltip title={`Ver detalle · ${row.evidence.length} fotos`}><Button aria-label={`Ver detalle de ${row.taskName}`} icon={<EyeOutlined />} onClick={() => setDetail(row)} /></Tooltip>
              {canManage && ['Pending', 'Overdue'].includes(row.status) && <Tooltip title="Reemplazar responsable">
                <Button aria-label={`Reemplazar responsable de ${row.taskName}`} icon={<SwapOutlined />} onClick={() => { transferForm.resetFields(); setTransfer(row); }} />
              </Tooltip>}
            </div> },
          ]} />
      </> },
      { key: 'areas', label: 'Áreas', children: namedTable('areas') },
      { key: 'positions', label: 'Puestos operativos', children: namedTable('positions') },
      { key: 'tasks', label: 'Tareas y frecuencias', children: <>
        {configToolbar('tasks', 'Buscar tareas', 'Tarea, área o puesto')}
        <Table<ResponsibilityTask> {...tableOptions} loading={loading}
          dataSource={catalog.tasks.filter(row => matchesSearch(queries.tasks ?? '', row.name, names('areas', row.areaId), names('positions', row.positionId)))}
          locale={{ emptyText: emptyText(Boolean(queries.tasks?.trim()), 'No hay tareas configuradas') }}
          columns={[
            { title: 'Tarea', render: (_, row) => <><span className="personal-name">{row.name}</span>
              <span className="personal-meta">{names('areas', row.areaId)} · {names('positions', row.positionId)}</span>
              {!screens.lg && <span className="personal-meta">{frequencies.find(x => x.value === row.frequency)?.label} · {stages.find(x => x.value === row.stage)?.label}</span>}</> },
            { title: 'Frecuencia', responsive: ['lg'], render: (_, row) => frequencies.find(x => x.value === row.frequency)?.label },
            { title: 'Momento', responsive: ['lg'], render: (_, row) => stages.find(x => x.value === row.stage)?.label },
            { title: 'Estado', width: 88, render: (_, row) => activeTag(row.isActive) },
            ...(canManage ? [{ title: 'Acciones', width: 76, render: (_: unknown, row: ResponsibilityTask) => <div className="personal-actions">{editButton('tasks', row, row.name)}</div> }] : []),
          ]} />
      </> },
      { key: 'assignments', label: 'Rotaciones manuales', children: <>
        {configToolbar('assignments', 'Buscar rotaciones', 'Empleado o puesto')}
        <Table<ResponsibilityAssignment> {...tableOptions} loading={loading}
          dataSource={catalog.assignments.filter(row => matchesSearch(queries.assignments ?? '', employeeName(row.employeeId), names('positions', row.positionId)))}
          locale={{ emptyText: emptyText(Boolean(queries.assignments?.trim()), 'No hay rotaciones manuales') }}
          columns={[
            { title: 'Empleado y puesto', render: (_, row) => <><span className="personal-name">{employeeName(row.employeeId)}</span>
              <span className="personal-meta">{names('positions', row.positionId)}</span>
              {!screens.lg && <span className="personal-meta">{formatDate(row.fromDate)} – {formatDate(row.toDate)} · {row.shiftStartTime.slice(0, 5)}</span>}</> },
            { title: 'Vigencia', responsive: ['lg'], render: (_, row) => `${formatDate(row.fromDate)} – ${formatDate(row.toDate)}` },
            { title: 'Inicio de turno', width: 124, responsive: ['lg'], render: (_, row) => row.shiftStartTime.slice(0, 5) },
            { title: 'Estado', width: 88, render: (_, row) => activeTag(row.isActive) },
            ...(canManage ? [{ title: 'Acciones', width: 76, render: (_: unknown, row: ResponsibilityAssignment) => <div className="personal-actions">{editButton('assignments', row, employeeName(row.employeeId))}</div> }] : []),
          ]} />
      </> },
    ]} />
    <Modal className="personal-modal responsibilities-modal" title="Revisar tareas pendientes"
      open={!!pendingReview} onCancel={() => { if (!saving) setPendingReview(undefined); }}
      onOk={() => void refreshPending()} confirmLoading={saving} okText="Retirar pendientes" cancelText="Cerrar"
      footer={pendingReview?.changes.length ? undefined : null}>
      {pendingReview?.changes.length ? <div className="responsibilities-warning-list">
        {pendingReview.changes.map(change => <Alert key={change.retireId} type="info"
          title={`${change.taskName} · ${formatBranchDateTime(change.scheduledAtUtc)}`}
          description={<div>Retirar: {change.previousOwner}<br />Conservar: {change.currentOwner}</div>} />)}
      </div> : emptyText(false, 'No hay pendientes duplicadas que se puedan retirar')}
    </Modal>
    <Modal className="personal-modal responsibilities-modal" title={editor && editorNames[editor.kind][editor.value ? 1 : 0]}
      open={!!editor} onCancel={() => { if (!saving) setEditor(undefined); }} onOk={() => form.submit()}
      okText="Guardar" cancelText="Cancelar" confirmLoading={saving} width={680} forceRender>
      <Form form={form} layout="vertical" onFinish={values => void save(values)}>
        {editor?.kind !== 'assignments' && <Form.Item name="name" label="Nombre" rules={[{ required: true, whitespace: true, max: editor?.kind === 'tasks' ? 160 : 120 }]}><Input /></Form.Item>}
        {editor?.kind === 'positions' && <>
          <Form.Item name="workRoleId" label="Rol de Horarios">
            <Select allowClear showSearch optionFilterProp="label" placeholder="Sin vínculo: rotación manual"
              options={catalog.workRoles.map(x => ({ value: x.id, label: `${x.areaName} / ${x.name}` }))} />
          </Form.Item>
          <Form.Item noStyle shouldUpdate={(previous, current) => previous.workRoleId !== current.workRoleId}>
            {({ getFieldValue }) => getFieldValue('workRoleId') && <Form.Item name="roleSlot" label="Casillero" extra="En blanco: todos los turnos confirmados de este rol." rules={[{ type: 'integer', min: 1 }]}>
              <InputNumber min={1} precision={0} placeholder="Todos" />
            </Form.Item>}
          </Form.Item>
        </>}
        {editor?.kind === 'tasks' && <>
          <Row gutter={16}><Col xs={24} sm={12}><Form.Item name="areaId" label="Área" rules={[{ required: true }]}><Select showSearch optionFilterProp="label" options={catalog.areas.filter(x => x.isActive).map(x => ({ value: x.id, label: x.name }))} /></Form.Item></Col><Col xs={24} sm={12}><Form.Item name="positionId" label="Puesto responsable" rules={[{ required: true }]}><Select showSearch optionFilterProp="label" options={catalog.positions.filter(x => x.isActive).map(x => ({ value: x.id, label: x.name }))} /></Form.Item></Col></Row>
          <Form.Item name="instructions" label="Instrucciones"><Input.TextArea maxLength={2000} rows={3} /></Form.Item>
          <Row gutter={16}><Col xs={24} sm={12}><Form.Item name="frequency" label="Frecuencia" rules={[{ required: true }]}><Select options={frequencies} /></Form.Item></Col><Col xs={24} sm={12}><Form.Item name="anchor" label="Fecha inicial de la recurrencia" rules={[{ required: true }]}><DatePicker format="DD/MM/YYYY" /></Form.Item></Col></Row>
          {frequency === 'EveryNDays' && <Form.Item name="everyNDays" label="Cada cuántos días" rules={[{ required: true }]}><InputNumber min={1} max={366} /></Form.Item>}
          <Form.Item name="daysOfWeekMask" label="Días habilitados" getValueProps={(mask: number) => ({ value: [1, 2, 4, 8, 16, 32, 64].filter(bit => (mask & bit) !== 0) })} getValueFromEvent={(values: number[]) => values.reduce((sum, bit) => sum | bit, 0)}><Checkbox.Group options={['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'].map((label, i) => ({ label, value: 1 << i }))} /></Form.Item>
          <Row gutter={16}><Col xs={24} sm={12}><Form.Item name="stage" label="Momento del turno"><Select options={stages} /></Form.Item></Col><Col xs={24} sm={12}><Form.Item name="windowMinutes" label="Minutos para realizarla"><InputNumber min={5} max={240} /></Form.Item></Col></Row>
          {stage === 'DuringShift' && <Form.Item name="intervalMinutes" label="Repetir durante el turno cada (minutos)" extra="Dejar vacío para una sola revisión al inicio del turno."><InputNumber min={15} max={720} /></Form.Item>}
          <Form.Item name="photoMode" label="Evidencia desde la cámara"><Select options={photos} /></Form.Item>
          <div className="responsibilities-checklist"><Typography.Text strong>Controles de la actividad</Typography.Text>
          <Form.List name="checklist">{(fields, { add, remove }) => <>{fields.map((field, index) => <div className="responsibilities-check" key={field.key}>
            <div className="responsibilities-heading"><Typography.Text strong>Control {index + 1}</Typography.Text>
              <Tooltip title="Quitar control"><Button danger aria-label={`Quitar control ${index + 1}`} icon={<DeleteOutlined />} onClick={() => remove(field.name)} /></Tooltip></div>
            <Form.Item name={[field.name, 'key']} hidden><Input /></Form.Item>
            <Form.Item label="Nombre del control" name={[field.name, 'label']} rules={[{ required: true, max: 150 }]}><Input placeholder="Ej. Jabón de manos" /></Form.Item>
            <Form.Item label="Opciones de respuesta" name={[field.name, 'options']} rules={[{ required: true, type: 'array', min: 2, max: 10 }]}><Select mode="tags" tokenSeparators={[';']}
              onChange={(values: string[]) => {
                const path: ['checklist', number, 'attentionOptions'] = ['checklist', field.name, 'attentionOptions'];
                const attention = (form.getFieldValue(path) as string[] | undefined) ?? [];
                form.setFieldValue(path, attention.filter(value => values.includes(value)));
              }} /></Form.Item>
            <Form.Item noStyle shouldUpdate>{() => <Form.Item name={[field.name, 'attentionOptions']} label="Respuestas que requieren novedad"><Select mode="multiple" options={(form.getFieldValue(['checklist', field.name, 'options']) as string[] ?? []).map(value => ({ value, label: value }))} /></Form.Item>}</Form.Item>
          </div>)}<Button icon={<PlusOutlined />} onClick={() => add({ key: `check-${Date.now()}`, label: '', options: ['Conforme', 'Requiere atención'], attentionOptions: ['Requiere atención'] })}>Agregar control</Button></>}</Form.List>
          </div>
        </>}
        {editor?.kind === 'assignments' && <>
          <Form.Item name="positionId" label="Puesto operativo" rules={[{ required: true }]}><Select options={catalog.positions.filter(x => x.isActive && (!x.workRoleId || x.id === (editor?.value as ResponsibilityAssignment | undefined)?.positionId)).map(x => ({ value: x.id, label: x.name }))} /></Form.Item>
          <Form.Item name="employeeId" label="Empleado" rules={[{ required: true }]}><Select showSearch optionFilterProp="label" options={catalog.employees.map(x => ({ value: x.id, label: `${x.name}${x.hasUser ? '' : ' (sin usuario vinculado)'}` }))} /></Form.Item>
          <Form.Item name="period" label="Vigencia de la rotación" rules={[{ required: true }]}><DatePicker.RangePicker format="DD/MM/YYYY" /></Form.Item>
          <Form.Item name="shiftStart" label="Hora inicial del turno en Horarios" rules={[{ required: true }]}><TimePicker format="HH:mm" minuteStep={5} /></Form.Item>
        </>}
        <Form.Item name="isActive" label="Estado activo" valuePropName="checked"><Switch /></Form.Item>
      </Form>
    </Modal>
    <Modal className="personal-modal responsibilities-modal" open={!!detail} title={detail?.taskName} footer={null} onCancel={() => setDetail(undefined)}>
      {detail && <><Tag color={states[detail.status]?.[0]}>{states[detail.status]?.[1] ?? detail.status}</Tag><Descriptions size="small" column={1} items={[
        { key: 'owner', label: 'Responsable', children: `${detail.employeeName} · ${detail.positionName}` }, { key: 'area', label: 'Área', children: detail.areaName },
        { key: 'schedule', label: 'Horario', children: `${formatBranchDateTime(detail.availableAtUtc)} – ${formatBranchDateTime(detail.dueAtUtc)}` },
        ...(detail.registrationOpensAtUtc && detail.registrationClosesAtUtc ? [{
          key: 'registration', label: 'Ventana de registro', children: `${formatBranchDateTime(detail.registrationOpensAtUtc)} – ${formatBranchDateTime(detail.registrationClosesAtUtc)}`,
        }] : []),
        { key: 'instructions', label: 'Instrucciones', children: detail.instructions || 'Sin instrucciones' }, { key: 'completed', label: 'Registrada', children: detail.completedAtUtc ? formatBranchDateTime(detail.completedAtUtc) : 'Pendiente' },
        ...detail.checklist.map(check => ({ key: check.key, label: check.label, children: detail.answers.find(a => a.key === check.key)?.value ?? 'Sin registrar' })),
        { key: 'notes', label: 'Novedades', children: detail.notes ?? 'Sin observaciones' },
      ]} /><Space wrap>{detail.evidence.map(e => <Button key={e.id} icon={<CameraOutlined />} onClick={() => void showImage(e.id)}>{e.phase === 'Before' ? 'Antes' : 'Después'} · {e.capturedAtUtc ? formatBranchDateTime(e.capturedAtUtc) : ''}</Button>)}</Space></>}
    </Modal>
    <Modal className="personal-modal responsibilities-modal" open={!!image} title="Evidencia privada" footer={null} onCancel={() => setImage(undefined)}>{image && <img src={image} alt="Evidencia de la actividad" className="responsibilities-evidence" />}</Modal>
    <Modal className="personal-modal responsibilities-modal" open={!!transfer} title="Reemplazar responsable" confirmLoading={saving}
      onCancel={() => { if (!saving) setTransfer(undefined); }} onOk={() => transferForm.submit()} okText="Reemplazar" cancelText="Cancelar" forceRender>
      <Form form={transferForm} layout="vertical" onFinish={values => void transferActivity(values)}>
        {transfer && <div className="responsibilities-transfer-context"><span className="personal-name">{transfer.taskName}</span><span className="personal-meta">{transfer.employeeName}</span></div>}
        <Form.Item name="employeeId" label="Persona que cubrirá esta actividad" rules={[{ required: true }]}><Select showSearch optionFilterProp="label" options={catalog.employees.filter(x => x.id !== transfer?.employeeId).map(x => ({ value: x.id, label: x.name }))} /></Form.Item>
        <Form.Item name="reason" label="Motivo del reemplazo" rules={[{ required: true, whitespace: true, max: 500 }]}><Input.TextArea /></Form.Item>
        <Form.Item name="includeShiftPending" valuePropName="checked"><Checkbox>Incluir las demás tareas pendientes de esta persona en el mismo turno</Checkbox></Form.Item>
      </Form>
    </Modal>
  </section>;
}
