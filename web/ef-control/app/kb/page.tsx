'use client';
import { usePolling } from '../../lib/usePolling';
import { efApi } from '../../lib/ef-api';
import { Topbar } from '../../components/Topbar';
import { Panel } from '../../components/Panel';

export default function KBPage() {
  const { data, loading, error } = usePolling(() => efApi.kb());

  return (
    <>
      <Topbar section="Knowledge Base" />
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
          <>
            <Panel title="Process Chains" tag={`${data.chain_count} chains`}>
              <div>
                {data.process_chains.length === 0 ? (
                  <span style={{ color: 'var(--ef-muted)', fontSize: 12 }}>No process chains.</span>
                ) : data.process_chains.map((chain, index) => (
                  <div
                    key={chain.name}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '8px 0',
                      borderBottom: index < data.process_chains.length - 1 ? '1px solid var(--ef-border)' : undefined,
                    }}
                  >
                    <span style={{
                      color: 'var(--ef-muted)',
                      fontSize: 11,
                      width: 16,
                      textAlign: 'center',
                      flexShrink: 0,
                    }}>
                      ⟳
                    </span>
                    <span style={{ color: 'var(--ef-text-2)' }}>
                      {chain.name}
                    </span>
                    <span style={{ flex: 1 }} />
                    <span style={{ color: 'var(--ef-muted)', fontSize: 10 }}>
                      {chain.type}
                    </span>
                  </div>
                ))}
              </div>
            </Panel>

            <Panel title="Vector Store" tag="vectors">
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '8px 0',
              }}>
                <span style={{
                  color: 'var(--ef-muted)',
                  fontSize: 11,
                  width: 16,
                  textAlign: 'center',
                  flexShrink: 0,
                }}>
                  ◧
                </span>
                <span style={{ color: 'var(--ef-text-2)' }}>
                  {data.vector_store.path}
                </span>
                <span style={{ flex: 1 }} />
                <span style={{ color: 'var(--ef-muted)', fontSize: 10 }}>
                  {data.vector_store.file_count} files
                </span>
              </div>
            </Panel>
          </>
        ) : null}
      </div>
    </>
  );
}
