'use client';
import { usePolling } from '../../lib/usePolling';
import { efApi } from '../../lib/ef-api';
import { Topbar } from '../../components/Topbar';
import { Panel } from '../../components/Panel';

export default function IntegrityPage() {
  const { data, loading, error } = usePolling(() => efApi.integrity(), 10000);

  return (
    <>
      <Topbar section="Integrity" pollSeconds={10} />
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
            <Panel title="Integrity" tag={`${data.count} files · ${data.registry_ok ? 'constitution locked' : 'HASH MISMATCH'}`}>
              <div>
                {data.files.length === 0 ? (
                  <span style={{ color: 'var(--ef-muted)', fontSize: 12 }}>No files tracked.</span>
                ) : data.files.map((file, index) => (
                  <div
                    key={file.path}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '8px 0',
                      borderBottom: index < data.files.length - 1 ? '1px solid var(--ef-border)' : undefined,
                    }}
                  >
                    <div style={{
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      background: file.ok ? 'var(--ef-green)' : 'var(--ef-red)',
                      boxShadow: file.ok ? '0 0 4px var(--ef-green-glow)' : '0 0 4px var(--ef-red-glow)',
                      flexShrink: 0,
                    }} />
                    <span style={{ color: 'var(--ef-text-2)', flex: 1 }}>
                      {file.filename}
                    </span>
                    <span style={{
                      color: 'var(--ef-muted)',
                      fontSize: 10,
                      fontVariantNumeric: 'tabular-nums',
                    }}>
                      {file.hash.slice(0, 8)}…
                    </span>
                  </div>
                ))}
              </div>
            </Panel>

            <div style={{
              fontSize: 11,
              color: data.registry_ok ? 'var(--ef-green)' : 'var(--ef-red)',
            }}>
              {data.registry_ok ? '✓ Registry hash verified' : '✗ Registry hash mismatch'}
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}
