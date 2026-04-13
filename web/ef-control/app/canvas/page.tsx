'use client';
import { usePolling } from '../../lib/usePolling';
import { efApi, CanvasInboxItem } from '../../lib/ef-api';
import { Topbar } from '../../components/Topbar';
import { Panel } from '../../components/Panel';

const CARD_STATE_COLOR: Record<string, string> = {
  ASSEMBLED: 'var(--ef-green)',
  REVIEW:    'var(--ef-yellow)',
};

const BADGE: Record<string, string> = {
  has_diagram:   '◈ diagram',
  has_template:  '◻ template',
  has_code_spec: '⊞ code spec',
};

export default function CanvasPage() {
  const { data, loading, error } = usePolling(() => efApi.canvas(), 5000);

  const formatTs = (ts: string) => {
    try { return new Date(ts).toLocaleString(); } catch { return ts; }
  };

  return (
    <>
      <Topbar section="Canvas Inbox" />
      <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16, overflowY: 'auto', flex: 1 }}>
        {loading && !data ? (
          <div style={{ color: 'var(--ef-text-2)' }}>Loading…</div>
        ) : error ? (
          <div style={{ color: 'var(--ef-red)' }}>{error}</div>
        ) : data ? (
          <Panel title="Canvas Inbox" tag={`${data.count} unread`}>
            <div>
              {data.items.length === 0 ? (
                <span style={{ color: 'var(--ef-muted)', fontSize: 12 }}>
                  No items in canvas inbox — run the Pyramid pipeline with destination: personal_canvas.
                </span>
              ) : data.items.map((item: CanvasInboxItem, index: number) => (
                <div
                  key={item.output_id}
                  style={{
                    padding: '12px 0',
                    borderBottom: index < data.items.length - 1 ? '1px solid var(--ef-border)' : undefined,
                    display: 'flex', flexDirection: 'column', gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{
                      fontSize: 9, padding: '1px 6px', borderRadius: 3,
                      background: 'var(--ef-border)',
                      color: CARD_STATE_COLOR[item.card_state] ?? 'var(--ef-muted)',
                      fontWeight: 600, letterSpacing: '0.08em',
                    }}>
                      {item.card_state}
                    </span>
                    {item.source_domains.map(d => (
                      <span key={d} style={{ fontSize: 9, color: 'var(--ef-muted)', padding: '1px 5px', borderRadius: 3, background: 'var(--ef-border)' }}>
                        {d}
                      </span>
                    ))}
                    <span style={{ flex: 1 }} />
                    <span style={{ fontSize: 10, color: 'var(--ef-muted)' }}>{formatTs(item.received_at)}</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ef-text-2)', lineHeight: 1.5 }}>
                    {item.summary}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {(['has_diagram', 'has_template', 'has_code_spec'] as const).filter(k => item[k]).map(k => (
                      <span key={k} style={{ fontSize: 9, color: 'var(--ef-muted)', padding: '1px 6px', borderRadius: 3, background: 'var(--ef-border)' }}>
                        {BADGE[k]}
                      </span>
                    ))}
                    <span style={{ fontSize: 9, color: 'var(--ef-muted)', fontFamily: 'monospace', marginLeft: 'auto' }}>
                      {item.output_id}
                    </span>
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
