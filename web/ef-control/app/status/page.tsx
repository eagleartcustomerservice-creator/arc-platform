'use client';
import { usePolling } from '../../lib/usePolling';
import { efApi } from '../../lib/ef-api';
import { Topbar } from '../../components/Topbar';
import { StatCard } from '../../components/StatCard';

export default function StatusPage() {
  const { data, loading, error } = usePolling(() => efApi.status());

  const getStateColor = (state: string): string => {
    switch (state?.toLowerCase()) {
      case 'healthy':
        return 'var(--ef-green)';
      case 'flagged':
        return 'var(--ef-yellow)';
      case 'degraded':
        return 'var(--ef-orange)';
      case 'locked':
        return 'var(--ef-red)';
      default:
        return 'var(--ef-text-2)';
    }
  };

  const formatLastCycle = (timestamp: number | undefined): string => {
    if (!timestamp) return '—';
    try {
      return new Date(Number(timestamp) * 1000).toLocaleTimeString();
    } catch {
      return '—';
    }
  };

  return (
    <>
      <Topbar section="DBMS State" />
      <div style={{
        padding: 20,
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        overflowY: 'auto',
        flex: 1,
      }}>
        {loading && !data ? (
          <div style={{ color: 'var(--ef-text-2)' }}>Loading…</div>
        ) : error ? (
          <div style={{ color: 'var(--ef-red)' }}>{error}</div>
        ) : data ? (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: 12,
          }}>
            <StatCard
              label="DBMS State"
              value={data.state.toUpperCase()}
              valueColor={getStateColor(data.state)}
            />
            <StatCard
              label="Anomalies"
              value={String(data.anomaly_count)}
              sub="detected this cycle"
            />
            <StatCard
              label="Cycle Count"
              value={String(data.cycle_count)}
              sub="total DBMS cycles"
            />
            <StatCard
              label="Last Cycle"
              value={formatLastCycle(data.last_cycle)}
              sub="last cycle timestamp"
            />
          </div>
        ) : null}
      </div>
    </>
  );
}
