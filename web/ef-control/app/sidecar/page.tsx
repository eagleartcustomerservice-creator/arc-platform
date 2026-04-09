'use client';
import { usePolling } from '../../lib/usePolling';
import { efApi } from '../../lib/ef-api';
import { Topbar } from '../../components/Topbar';
import { Panel } from '../../components/Panel';

export default function SidecarPage() {
  const { data, loading, error } = usePolling(() => efApi.health());

  const isHealthy = data?.status === 'ok';

  const rows = [
    { label: 'EF Sidecar :8080', value: data?.status ?? '—', isStatus: true },
    { label: 'Inference', value: 'available', isStatus: false },
    { label: 'Fleet Dispatch', value: 'available', isStatus: false },
    { label: 'Management', value: 'mounted', isStatus: false },
  ];

  return (
    <>
      <Topbar section="Sidecar Health" />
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
          <Panel title="Sidecar Health">
            <div>
              {rows.map((row, index) => (
                <div
                  key={row.label}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '8px 0',
                    borderBottom: index < rows.length - 1 ? '1px solid var(--ef-border)' : undefined,
                  }}
                >
                  {row.isStatus && (
                    <div style={{
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      background: isHealthy ? 'var(--ef-green)' : 'var(--ef-red)',
                      boxShadow: isHealthy ? '0 0 4px #22c55e66' : '0 0 4px #ef444466',
                      flexShrink: 0,
                    }} />
                  )}
                  <span style={{ color: 'var(--ef-text-2)' }}>
                    {row.label}
                  </span>
                  <span style={{ flex: 1 }} />
                  <span style={{
                    color: row.isStatus ? (isHealthy ? 'var(--ef-green)' : 'var(--ef-red)') : 'var(--ef-text-2)',
                    fontSize: 12,
                  }}>
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          </Panel>
        ) : null}
      </div>
    </>
  );
}
