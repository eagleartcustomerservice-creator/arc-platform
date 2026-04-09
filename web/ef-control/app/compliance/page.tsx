'use client';
import { usePolling } from '../../lib/usePolling';
import { efApi } from '../../lib/ef-api';
import { Topbar } from '../../components/Topbar';
import { Panel } from '../../components/Panel';

export default function CompliancePage() {
  const { data, loading, error } = usePolling(() => efApi.compliance(), 10000);

  const formatTimestamp = (timestamp: string): string => {
    try {
      return new Date(timestamp).toLocaleString();
    } catch {
      return '—';
    }
  };

  return (
    <>
      <Topbar section="Compliance" pollSeconds={10} />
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
          <Panel title="Compliance Records" tag={`${data.count} records`}>
            <div>
              {data.records.length === 0 ? (
                <span style={{ color: 'var(--ef-muted)' }}>No compliance records.</span>
              ) : data.records.map((record, index) => (
                <div
                  key={record.record_id}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    padding: '8px 0',
                    borderBottom: index < data.records.length - 1 ? '1px solid var(--ef-border)' : undefined,
                  }}
                >
                  <div style={{ flex: 1 }}>
                    <div style={{ color: 'var(--ef-text-2)', fontSize: 12 }}>
                      {record.event_type}
                    </div>
                    <div style={{ color: 'var(--ef-muted)', fontSize: 10, marginTop: 2 }}>
                      {record.source}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ color: 'var(--ef-muted)', fontSize: 10 }}>
                      {formatTimestamp(record.timestamp)}
                    </div>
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
