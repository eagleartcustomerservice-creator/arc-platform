'use client';
import { usePolling } from '../../lib/usePolling';
import { efApi } from '../../lib/ef-api';
import { Topbar } from '../../components/Topbar';
import { Panel } from '../../components/Panel';

export default function RolesPage() {
  const { data, loading, error } = usePolling(() => efApi.roles());

  return (
    <>
      <Topbar section="Role Chain" />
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
          <Panel title="Role Chain" tag={`${data.count} roles`}>
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 12,
            }}>
              {data.roles.length === 0 ? (
                <span style={{ color: 'var(--ef-muted)', fontSize: 12, gridColumn: '1 / -1' }}>No roles registered.</span>
              ) : data.roles.map((role) => (
                <div
                  key={`${role.tier}-${role.name}`}
                  style={{
                    background: 'var(--ef-bg)',
                    border: '1px solid var(--ef-border)',
                    borderRadius: 6,
                    padding: '10px 12px',
                  }}
                >
                  <div style={{
                    fontSize: 9,
                    letterSpacing: '0.15em',
                    color: 'var(--ef-muted)',
                    marginBottom: 4,
                    textTransform: 'uppercase',
                  }}>
                    {role.tier}
                  </div>
                  <div style={{
                    fontSize: 13,
                    color: 'var(--ef-text-2)',
                  }}>
                    {role.name}
                  </div>
                  <div style={{
                    fontSize: 10,
                    color: 'var(--ef-muted)',
                    marginTop: 2,
                  }}>
                    active
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        ) : null}
      </div>
    </>
  );
}
