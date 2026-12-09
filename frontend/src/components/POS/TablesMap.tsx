import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Empty, Spin, Tooltip, theme } from 'antd';
import { CheckCircleOutlined, ClockCircleOutlined, FormOutlined, PlusOutlined, ReloadOutlined, UserOutlined } from '@ant-design/icons';
import { tableServiceApi } from '../../services/api';
import type { RestaurantTableDto } from '../../types';
import { formatError } from '../../utils/errorHandler';
import { compareTablesByNumber } from '../../utils/tableOrdering';
import { useAuth } from '../../context/useAuth';
import { subscribeTableMap } from '../../services/tableMapRealtime';
import './TablesMap.css';

interface Props {
  branchId: string;
  onSelectTable: (table: RestaurantTableDto) => void;
  refreshKey?: number;
}

interface AreaGroup {
  area: string;
  tables: RestaurantTableDto[];
}

const getAreaLabel = (area?: string | null) => area?.trim() || 'General';

export default function TablesMap({ branchId, onSelectTable, refreshKey }: Props) {
  const { token } = useAuth();
  const { token: colors } = theme.useToken();
  const [snapshot, setSnapshot] = useState<{ branchId: string; tables: RestaurantTableDto[] }>();
  const tables = useMemo(() => snapshot?.branchId === branchId ? snapshot.tables : [], [snapshot, branchId]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let active = true;
    let inFlight = false;
    let refreshPending = false;
    let eventTimer: ReturnType<typeof setTimeout> | undefined;
    setError(null);
    const load = async (silent = false) => {
      if (inFlight) { refreshPending = true; return; }
      inFlight = true;
      if (!silent) setLoading(true);
      try {
        const { data } = await tableServiceApi.getTables(branchId);
        if (active) {
          setSnapshot({ branchId, tables: data.filter(m => m.isActive).sort(compareTablesByNumber) });
          setNow(new Date());
          setError(null);
        }
      } catch (e) {
        if (active) setError(formatError(e));
      } finally {
        inFlight = false;
        if (active) setLoading(false);
        if (active && refreshPending) {
          refreshPending = false;
          if (document.visibilityState === 'visible') void load(true);
        }
      }
    };
    const resume = () => {
      setNow(new Date());
      if (document.visibilityState === 'visible') void load(true);
    };
    const changed = () => {
      if (!active || document.visibilityState !== 'visible' || eventTimer !== undefined) return;
      eventTimer = setTimeout(() => { eventTimer = undefined; if (active) void load(true); }, 200);
    };
    void load();
    const unsubscribe = token ? subscribeTableMap({
      apiUrl: import.meta.env.VITE_API_URL, token, branchId, onChange: changed,
    }) : undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load(true);
    }, 120_000);
    window.addEventListener('focus', resume);
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      active = false;
      window.clearInterval(timer);
      clearTimeout(eventTimer);
      unsubscribe?.();
      window.removeEventListener('focus', resume);
      window.removeEventListener('online', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [branchId, token, refreshKey, reloadKey]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const areaGroups = useMemo<AreaGroup[]>(() => {
    const groups = new Map<string, AreaGroup>();

    tables.forEach(table => {
      const area = getAreaLabel(table.area);
      const group = groups.get(area);

      if (group) {
        group.tables.push(table);
        return;
      }

      groups.set(area, { area, tables: [table] });
    });

    return Array.from(groups.values())
      .map(group => ({
        ...group,
        tables: [...group.tables].sort(compareTablesByNumber),
      }))
      .sort((a, b) => compareTablesByNumber(a.tables[0], b.tables[0]));
  }, [tables]);

  return (
    <div className="tables-map">
      <div className="tables-map-toolbar">
        <Button icon={<ReloadOutlined />} loading={loading} onClick={() => setReloadKey(key => key + 1)} size="small">Actualizar</Button>
      </div>
      {error && <Alert type="warning" showIcon title="No se pudo actualizar el mapa de mesas"
        description={error} style={{ marginBottom: 12 }} />}
      {loading && tables.length === 0 ? <Spin style={{ display: 'block', margin: '40px auto' }} /> :
        tables.length === 0 && !error ? <Empty description="No hay mesas configuradas" image={Empty.PRESENTED_IMAGE_SIMPLE}>
          <Button type="primary" icon={<PlusOutlined />}>Ir a configurar mesas</Button>
        </Empty> : null}

      {areaGroups.map(group => (
        <section key={group.area} className="tables-map-area" aria-label={`Mesas de ${group.area}`}>
          <h3 className="tables-map-heading" style={{ color: colors.colorTextSecondary }}>
            Área: {group.area}
          </h3>
          <div className="tables-map-grid">
            {group.tables.map(table => {
              const occupied = table.currentStatus === 'Occupied';
              const draft = table.currentStatus === 'Draft';
              const status = occupied ? 'occupied' : draft ? 'draft' : 'free';
              const statusLabel = occupied ? 'Ocupada' : draft ? 'Borrador' : 'Libre';
              const orderStartedAt = table.currentOrderStartedAt;
              const showOrderInfo = (occupied || draft) && !!orderStartedAt;
              const elapsed = showOrderInfo ? formatElapsed(orderStartedAt, now) : null;
              const pending = formatCurrency(table.pendingPaymentTotal ?? 0);
              return (
                <Tooltip key={table.id} title={`${group.area} · ${table.capacity} personas`}>
                  <button
                    type="button"
                    className="tables-map-tile"
                    data-status={status}
                    aria-label={`Mesa ${table.code}, ${statusLabel}, ${table.capacity} personas${showOrderInfo ? `, ${elapsed}, pendiente ${pending}` : ''}${table.currentOrderWaiterName ? `, ${table.currentOrderWaiterName}` : ''}`}
                    onClick={() => onSelectTable(table)}
                    style={{
                      color: colors.colorText,
                    }}
                  >
                    <span className="tables-map-tile-header">
                      <strong className="tables-map-name">Mesa {table.code}</strong>
                      <span className="tables-map-status">
                        {occupied ? <ClockCircleOutlined aria-hidden /> : draft ? <FormOutlined aria-hidden /> : <CheckCircleOutlined aria-hidden />}
                        {statusLabel}
                      </span>
                    </span>
                    {(occupied || draft) && table.currentOrderWaiterName && (
                      <span className="tables-map-waiter" style={{ color: colors.colorTextSecondary }}>
                        <UserOutlined aria-hidden style={{ marginRight: 4 }} />
                        {table.currentOrderWaiterName}
                      </span>
                    )}
                    {!occupied && !draft && (
                      <span className="tables-map-capacity" style={{ color: colors.colorTextSecondary }}>{table.capacity} personas</span>
                    )}
                    {showOrderInfo && (
                      <span className="tables-map-order-info">
                        <span style={{ color: colors.colorTextSecondary }}>Tiempo: <strong>{elapsed}</strong></span>
                        <span>Pendiente: <strong>{pending}</strong></span>
                      </span>
                    )}
                  </button>
                </Tooltip>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function formatElapsed(startedAt: string, now: Date) {
  const start = new Date(startedAt);
  if (Number.isNaN(start.getTime())) return '--';

  const totalMinutes = Math.max(0, Math.floor((now.getTime() - start.getTime()) / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours <= 0) return `${minutes} min`;
  return `${hours}h ${minutes.toString().padStart(2, '0')}m`;
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
  }).format(value);
}
