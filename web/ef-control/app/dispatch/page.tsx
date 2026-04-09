'use client';
import { usePolling } from '../../lib/usePolling';
import { efApi, DispatchJob } from '../../lib/ef-api';
import { Topbar } from '../../components/Topbar';
import { Panel } from '../../components/Panel';

export default function DispatchPage() {
  const { data, loading, error } = usePolling(() => efApi.dispatch(), 5000);

  const getStatusColor = (status: DispatchJob['status']): { color: string; glow?: string } => {
    switch (status) {
      case 'complete':
        return { color: 'var(--ef-green)', glow: '0 0 4px var(--ef-green-glow)' };
      case 'partial':
        return { color: 'var(--ef-yellow)', glow: '0 0 4px #facc1566' };
      case 'failed':
        return { color: 'var(--ef-red)', glow: '0 0 4px var(--ef-red-glow)' };
      default:
        return { color: 'var(--ef-muted)' };
    }
  };

  const formatTimestamp = (timestamp: string | null | undefined): string => {
    if (!timestamp) return '—';
    try {
      return new Date(timestamp).toLocaleString();
    } catch {
      return '—';
    }
  };

  return (
    <>
      <Topbar section="Dispatch Jobs" />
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
          <Panel title="Dispatch Jobs" tag={`${data.count} jobs`}>
            <div>
              {data.jobs.length === 0 ? (
                <span style={{ color: 'var(--ef-muted)' }}>No dispatch jobs recorded.</span>
              ) : data.jobs.map((job, index) => {
                const statusStyle = getStatusColor(job.status);
                return (
                  <div
                    key={job.record_id ?? job.dispatch_id ?? `job-${index}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '8px 0',
                      borderBottom: index < data.jobs.length - 1 ? '1px solid var(--ef-border)' : undefined,
                    }}
                  >
                    <div
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: '50%',
                        background: statusStyle.color,
                        boxShadow: statusStyle.glow,
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ color: 'var(--ef-text-2)' }}>
                      {job.project_title ?? 'Unknown'}
                    </span>
                    <span style={{ flex: 1 }} />
                    <span style={{ color: 'var(--ef-muted)', fontSize: 11 }}>
                      {formatTimestamp(job.timestamp)}
                    </span>
                  </div>
                );
              })}
            </div>
          </Panel>
        ) : null}
      </div>
    </>
  );
}
