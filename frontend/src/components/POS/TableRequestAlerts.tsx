import { useEffect, useRef, useState } from 'react';
import { Alert, App, Badge, Button, Drawer, Empty, Space, Switch, Tag, Tooltip, Typography } from 'antd';
import { BellOutlined, CheckOutlined, DesktopOutlined, PlayCircleOutlined, ReloadOutlined, SoundOutlined, UserAddOutlined } from '@ant-design/icons';
import { useAuth } from '../../context/useAuth';
import { PERMISSIONS } from '../../constants/permissions';
import { REQUEST_STATUS_LABELS, REQUEST_STATUS_COLORS, REQUEST_TYPE_LABELS } from '../../constants/tableService';
import { tableServiceApi } from '../../services/api';
import { subscribeTableRequests } from '../../services/tableRequestRealtime';
import type { TableServiceRequestDto, TableServiceRequestStatus } from '../../types';
import { formatError } from '../../utils/errorHandler';
import { formatBranchTime } from '../../utils/branchTimeZone';
import { requestTableLabel, TableRequestAudio } from '../../utils/tableRequestAudio';
import { supportsTableRequestDesktop, TableRequestDesktop } from '../../utils/tableRequestDesktop';

export default function TableRequestAlerts() {
  const { token, branchId, hasPermission } = useAuth();
  if (!token || !branchId || !hasPermission(PERMISSIONS.pos.tableRequestsView)) return null;
  return <ActiveAlerts key={`${branchId}:${token}`} branchId={branchId} token={token}
    canUpdate={hasPermission(PERMISSIONS.pos.tableRequestsUpdate)} />;
}

function ActiveAlerts({ branchId, token, canUpdate }: { branchId: string; token: string; canUpdate: boolean }) {
  const { notification, message } = App.useApp();
  const [open, setOpen] = useState(false);
  const openRef = useRef(open);
  openRef.current = open;
  const [requests, setRequests] = useState<TableServiceRequestDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [audioError, setAudioError] = useState('');
  const [connected, setConnected] = useState(false);
  const [sound, setSound] = useState(false);
  const [voice, setVoice] = useState(true);
  const [enabling, setEnabling] = useState(false);
  const [desktopEnabled, setDesktopEnabled] = useState(false);
  const [desktopEnabling, setDesktopEnabling] = useState(false);
  const [desktopError, setDesktopError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const reload = useRef<() => void>(() => {});
  const audio = useRef<TableRequestAudio | null>(null);
  const desktop = useRef<TableRequestDesktop | null>(null);
  const wanted = useRef({ sound: true, desktop: true });
  const soundReady = useRef(false);
  const desktopReady = useRef(false);
  const activation = useRef<{
    sound: (test: boolean, gesture?: boolean) => Promise<void>;
    desktop: (prompt: boolean, test: boolean) => Promise<void>;
  } | null>(null);

  useEffect(() => {
    let active = true, inFlight = false, pending = false, initialized = false;
    let eventTimer: ReturnType<typeof setTimeout> | undefined;
    const seen = new Set<string>();
    const player = new TableRequestAudio(() => {
      if (active) { soundReady.current = false; setSound(false); setAudioError('El navegador detuvo el audio. Haz clic en el ERP para reactivarlo.'); }
    });
    audio.current = player;
    const desktopAlerts = new TableRequestDesktop(() => {
      if (active) { setOpen(true); reload.current(); }
    }, reason => { if (active) { desktopReady.current = false; setDesktopEnabled(false); setDesktopError(reason); } });
    desktop.current = desktopAlerts;
    let soundAttempt = 0, soundPending = false, desktopPending = false, permissionRequested = false;
    const enableSound = async (test: boolean, gesture = false) => {
      if (!active || !wanted.current.sound || soundReady.current || (soundPending && !gesture)) return;
      const attempt = ++soundAttempt;
      soundPending = true; setEnabling(true);
      try {
        const enabled = await player.enable({ test });
        if (!active || attempt !== soundAttempt) return;
        if (!wanted.current.sound) { player.disable(); return; }
        soundReady.current = enabled;
        setSound(enabled); if (enabled) setAudioError('');
      } catch (e) {
        if (active && attempt === soundAttempt && wanted.current.sound) {
          soundReady.current = false; setSound(false); setAudioError(formatError(e));
        }
      } finally { if (active && attempt === soundAttempt) { soundPending = false; setEnabling(false); } }
    };
    const enableDesktop = async (prompt: boolean, test: boolean) => {
      if (!active || !wanted.current.desktop || desktopReady.current || desktopPending || !supportsTableRequestDesktop()) return;
      desktopPending = true; setDesktopEnabling(true);
      try {
        const enabled = await desktopAlerts.enable({ requestPermission: prompt, test });
        if (!active) return;
        if (!wanted.current.desktop) { desktopAlerts.disable(); return; }
        desktopReady.current = enabled;
        setDesktopEnabled(enabled); if (enabled) setDesktopError('');
      } catch (e) { if (active && wanted.current.desktop) { setDesktopEnabled(false); setDesktopError(formatError(e)); } }
      finally { if (active) { desktopPending = false; setDesktopEnabling(false); } }
    };
    activation.current = { sound: enableSound, desktop: enableDesktop };
    // Browser permission prompts and autoplay retries must run inside a real gesture.
    const interact = (event: Event) => {
      if (!event.isTrusted || (event instanceof KeyboardEvent && (event.repeat || !['Enter', ' '].includes(event.key)))) return;
      if (event.target instanceof Element && event.target.closest('[role="switch"]')) return;
      void enableSound(false, true);
      if (supportsTableRequestDesktop()) {
        const permission = window.Notification.permission;
        if (permission === 'granted') void enableDesktop(false, false);
        else if (permission === 'default' && !permissionRequested && wanted.current.desktop) {
          permissionRequested = true; void enableDesktop(true, false);
        }
      }
    };
    window.addEventListener('pointerdown', interact, true);
    window.addEventListener('keydown', interact, true);
    void enableSound(false);
    void enableDesktop(false, false);
    const load = async () => {
      if (!active) return;
      if (inFlight) { pending = true; return; }
      inFlight = true;
      try {
        const response = await tableServiceApi.getActiveRequests();
        if (!active || pending) return;
        const rows = response.data.filter(r => r.branchId.toLowerCase() === branchId.toLowerCase()
          && [1, 2, 3].includes(r.status)).sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
        const fresh = initialized ? rows.filter(r => r.status === 1 && !seen.has(r.id)) : [];
        for (const row of rows) seen.add(row.id);
        initialized = true;
        setRequests(rows); setError(''); setNow(Date.now());
        desktopAlerts.retain(rows);
        if (fresh.length) {
          player.announce(fresh);
          desktopAlerts.announce(fresh);
          if (!openRef.current) notification.info({ key: 'table-requests-new', title: fresh.length === 1 ? requestTableLabel(fresh[0]) : `${fresh.length} nuevas solicitudes de mesas`,
            description: fresh.length === 1 ? fresh[0].customMessage || REQUEST_TYPE_LABELS[fresh[0].type] : undefined,
            duration: 8, onClick: () => setOpen(true), placement: 'topRight' });
        }
      } catch (e) { if (active) setError(formatError(e)); }
      finally {
        inFlight = false;
        if (active) {
          setLoading(false);
          if (pending) { pending = false; void load(); }
        }
      }
    };
    reload.current = () => { void load(); };
    const changed = () => {
      if (eventTimer !== undefined) return;
      eventTimer = setTimeout(() => { eventTimer = undefined; void load(); }, 150);
    };
    const resume = () => { if (document.visibilityState !== 'hidden') { setNow(Date.now()); void load(); } };
    void load();
    const unsubscribe = subscribeTableRequests({ apiUrl: import.meta.env.VITE_API_URL, token, branchId,
      onChange: changed, onSync: () => void load(), onConnection: value => { if (active) setConnected(value); } });
    const backup = setInterval(resume, 120000);
    const clock = setInterval(() => setNow(Date.now()), 30000);
    window.addEventListener('focus', resume); window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      active = false; reload.current = () => {}; audio.current = null; player.dispose(); unsubscribe();
      activation.current = null; soundReady.current = false; desktopReady.current = false;
      window.removeEventListener('pointerdown', interact, true); window.removeEventListener('keydown', interact, true);
      desktop.current = null; desktopAlerts.dispose();
      notification.destroy('table-requests-new');
      clearInterval(backup); clearInterval(clock); clearTimeout(eventTimer);
      window.removeEventListener('focus', resume); window.removeEventListener('online', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [branchId, token, notification]);

  const toggleSound = async (enabled: boolean) => {
    wanted.current.sound = enabled;
    if (!enabled) { audio.current?.disable(); soundReady.current = false; setSound(false); setAudioError(''); return; }
    await activation.current?.sound(true, true);
  };
  const act = async (id: string, status?: TableServiceRequestStatus) => {
    setBusy(id);
    try {
      if (status) await tableServiceApi.setRequestStatus(id, { status });
      else await tableServiceApi.takeRequest(id);
    } catch (e) { message.error(formatError(e)); }
    finally { setBusy(null); reload.current(); }
  };
  const toggleDesktop = async (enabled: boolean) => {
    wanted.current.desktop = enabled;
    if (!enabled) { desktop.current?.disable(); desktopReady.current = false; setDesktopEnabled(false); setDesktopError(''); return; }
    setDesktopError(''); await activation.current?.desktop(true, true);
  };

  return <>
    <Tooltip title={`Solicitudes de mesas · sonido ${sound ? 'activado' : 'desactivado'}`}>
      <Badge count={requests.length} overflowCount={99}>
        <Button type="text" aria-label="Solicitudes de mesas" icon={<BellOutlined />} onClick={() => setOpen(true)} />
      </Badge>
    </Tooltip>
    <Drawer title={`Solicitudes de mesas (${requests.length})`} open={open} onClose={() => setOpen(false)} size={520}
      extra={<Tooltip title="Actualizar solicitudes"><Button aria-label="Actualizar solicitudes" icon={<ReloadOutlined />} loading={loading} onClick={() => reload.current()} /></Tooltip>}>
      <Space wrap size={16} style={{ marginBottom: 16 }}>
        <Space><Typography.Text>Sonido</Typography.Text><Switch aria-label="Sonido de solicitudes" checked={sound} loading={enabling} onChange={enabled => void toggleSound(enabled)} /></Space>
        <Space><Typography.Text>Voz</Typography.Text><Switch aria-label="Voz de solicitudes" checked={voice} disabled={!window.speechSynthesis}
          onChange={enabled => { setVoice(enabled); audio.current?.setVoice(enabled); }} /></Space>
        <Tooltip title="Probar parlante"><Button aria-label="Probar parlante" icon={<SoundOutlined />} disabled={!sound} onClick={() => audio.current?.test()} /></Tooltip>
        <Space><Typography.Text>Escritorio</Typography.Text><Switch aria-label="Notificaciones de escritorio" checked={desktopEnabled}
          disabled={!supportsTableRequestDesktop()} loading={desktopEnabling} onChange={enabled => void toggleDesktop(enabled)} /></Space>
        <Tooltip title="Probar notificacion de escritorio"><Button aria-label="Probar notificacion de escritorio" icon={<DesktopOutlined />}
          disabled={!desktopEnabled} onClick={() => desktop.current?.test()} /></Tooltip>
        {!connected && <Tag color="warning">Sin conexion en tiempo real</Tag>}
      </Space>
      {error && <Alert type="warning" showIcon title={error} style={{ marginBottom: 16 }} />}
      {audioError && <Alert type="warning" showIcon title={audioError} style={{ marginBottom: 16 }} />}
      {!supportsTableRequestDesktop() && <Alert type="info" showIcon title="Notificaciones de escritorio no disponibles en este navegador o conexion. Usa HTTPS o localhost." style={{ marginBottom: 16 }} />}
      {desktopError && <Alert type="warning" showIcon title={desktopError} style={{ marginBottom: 16 }} />}
      {!requests.length && !loading && !error && <Empty description="Sin solicitudes pendientes" />}
      <div aria-live="polite">{requests.map(row => <section key={row.id} aria-label={`Solicitud ${row.id}`}
        style={{ borderBottom: '1px solid #e5e5e5', padding: '16px 0', overflowWrap: 'anywhere' }}>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between', alignItems: 'start' }}>
          <Typography.Text strong>{requestTableLabel(row)}</Typography.Text>
          <Tag color={REQUEST_STATUS_COLORS[row.status]}>{row.status === 1 ? 'Pendiente' : REQUEST_STATUS_LABELS[row.status]}</Tag>
        </div>
        <Typography.Paragraph style={{ margin: '8px 0' }}>{REQUEST_TYPE_LABELS[row.type] || 'Solicitud'}{row.customMessage ? ` · ${row.customMessage}` : ''}</Typography.Paragraph>
        <Typography.Text type="secondary">{formatBranchTime(row.requestedAt)} · {Math.max(0, Math.floor((now - Date.parse(row.requestedAt)) / 60000))} min</Typography.Text>
        {row.takenByName && <div><Typography.Text type="secondary">Responsable: {row.takenByName}</Typography.Text></div>}
        {canUpdate && <Space wrap style={{ marginTop: 12, display: 'flex' }}>
          {row.status === 1 && <Button icon={<UserAddOutlined />} disabled={busy !== null} loading={busy === row.id} onClick={() => void act(row.id)}>Tomar</Button>}
          {row.status === 2 && <Button icon={<PlayCircleOutlined />} disabled={busy !== null} loading={busy === row.id} onClick={() => void act(row.id, 3)}>En proceso</Button>}
          {(row.status === 2 || row.status === 3) && <Button type="primary" icon={<CheckOutlined />} disabled={busy !== null} loading={busy === row.id} onClick={() => void act(row.id, 4)}>Completar</Button>}
        </Space>}
      </section>)}</div>
    </Drawer>
  </>;
}
