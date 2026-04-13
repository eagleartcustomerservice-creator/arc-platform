'use client';
import { usePolling } from '../../lib/usePolling';
import { efApi } from '../../lib/ef-api';
import { Topbar } from '../../components/Topbar';
import { Panel } from '../../components/Panel';

export default function ChainsPage() {
  const { data, loading, error } = usePolling(() => efApi.chains());

  return (
    <>
      <Topbar section="Process Chains" />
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
          <Panel title="Process Chains" tag={`${data.count} chains`}>
            <div>
              {data.chains.length === 0 ? (
                <span style={{ color: 'var(--ef-muted)', fontSize: 12 }}>No active chains.</span>
              ) : data.chains.map((chain, index) => (
                <div
                  key={chain.name}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '8px 0',
                    borderBottom: index < data.chains.length - 1 ? '1px solid var(--ef-border)' : undefined,
                  }}
                >
                  <div style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: 'var(--ef-green)',
                    boxShadow: '0 0 4px var(--ef-green-glow)',
                    flexShrink: 0,
                  }} />
                  <span style={{ color: 'var(--ef-text-2)' }}>
                    {chain.name}
                  </span>
                  <span style={{ flex: 1 }} />
                  <span style={{ color: 'var(--ef-muted)', fontSize: 12 }}>
                    active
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
