'use client';
import { usePolling } from '../../lib/usePolling';
import { efApi } from '../../lib/ef-api';
import { Topbar } from '../../components/Topbar';
import { Panel } from '../../components/Panel';

export default function SidecarPage() {
  const { data, loading, error } = usePolling(() => efApi.health());

  const isHealthy = data?.status === 'ok';

  const capabilities = isHealthy
    ? [
        { label: 'Inference', value: 'available' },
        { label: 'Fleet Dispatch', value: 'available' },
        { label: 'Management', value: 'mounted' },
      ]
    : [];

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
              {/* Live status row */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '8px 0',
                borderBottom: isHealthy ? '1px solid var(--ef-border)' : undefined,
              }}>
                <div style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: isHealthy ? 'var(--ef-green)' : 'var(--ef-red)',
                  boxShadow: isHealthy ? '0 0 4px var(--ef-green-glow)' : '0 0 4px var(--ef-red-glow)',
                  flexShrink: 0,
                }} />
                <span style={{ color: 'var(--ef-text-2)' }}>EF Sidecar :8080</span>
                <span style={{ flex: 1 }} />
                <span style={{ color: isHealthy ? 'var(--ef-green)' : 'var(--ef-red)', fontSize: 12 }}>
                  {data.status}
                </span>
              </div>
              {/* Capability rows — only shown when sidecar is healthy */}
              {capabilities.map((cap, index) => (
                <div
                  key={cap.label}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '8px 0',
                    borderBottom: index < capabilities.length - 1 ? '1px solid var(--ef-border)' : undefined,
                  }}
                >
                  <span style={{ color: 'var(--ef-muted)', fontSize: 11 }}>{cap.label}</span>
                  <span style={{ flex: 1 }} />
                  <span style={{ color: 'var(--ef-text-2)', fontSize: 12 }}>{cap.value}</span>
                </div>
              ))}
            </div>
          </Panel>
        ) : null}
      </div>
    </>
  );
}
