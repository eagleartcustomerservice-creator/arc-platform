'use client';
import { useState } from 'react';
import { usePolling } from '../../lib/usePolling';
import { efApi, DispatchJob, DispatchResult } from '../../lib/ef-api';
import { Topbar } from '../../components/Topbar';
import { Panel } from '../../components/Panel';

const inputStyle: React.CSSProperties = {
  background: 'var(--ef-bg)',
  border: '1px solid var(--ef-border)',
  borderRadius: 4,
  color: 'var(--ef-text-2)',
  fontSize: 12,
  padding: '6px 8px',
  width: '100%',
  boxSizing: 'border-box',
};

export default function DispatchPage() {
  const { data, loading, error, refresh } = usePolling(() => efApi.dispatch(), 5000);

  const [title, setTitle]         = useState('');
  const [instructions, setInstructions] = useState('');
  const [priority, setPriority]   = useState<'high' | 'medium' | 'low'>('high');
  const [cardType, setCardType]   = useState('backend');
  const [cardTitle, setCardTitle] = useState('');
  const [cardContent, setCardContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult]       = useState<DispatchResult | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !cardTitle.trim() || !cardContent.trim()) return;
    setSubmitting(true);
    setResult(null);
    setSubmitError(null);
    try {
      const res = await efApi.submitDispatch({
        dispatch_id: `dispatch_${Date.now()}`,
        project_title: title.trim(),
        instructions: instructions.trim(),
        priority,
        assembled_cards: [{ type: cardType, title: cardTitle.trim(), content: cardContent.trim() }],
      });
      setResult(res);
      setTitle('');
      setInstructions('');
      setCardTitle('');
      setCardContent('');
      refresh();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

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
        {/* New Dispatch Form */}
        <Panel title="New Dispatch">
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ fontSize: 10, color: 'var(--ef-muted)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Project Title *</label>
                <input style={inputStyle} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. User auth system" required />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ fontSize: 10, color: 'var(--ef-muted)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Priority</label>
                <select style={inputStyle} value={priority} onChange={e => setPriority(e.target.value as 'high' | 'medium' | 'low')}>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label style={{ fontSize: 10, color: 'var(--ef-muted)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Instructions</label>
              <input style={inputStyle} value={instructions} onChange={e => setInstructions(e.target.value)} placeholder="High-level instructions for the fleet" />
            </div>
            <div style={{ fontSize: 10, color: 'var(--ef-muted)', textTransform: 'uppercase', letterSpacing: '0.1em', marginTop: 4 }}>Card</div>
            <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: 8 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ fontSize: 10, color: 'var(--ef-muted)' }}>Type</label>
                <select style={inputStyle} value={cardType} onChange={e => setCardType(e.target.value)}>
                  <option value="backend">Backend</option>
                  <option value="ui">UI</option>
                  <option value="data">Data</option>
                  <option value="docs">Docs</option>
                  <option value="qa">QA</option>
                </select>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ fontSize: 10, color: 'var(--ef-muted)' }}>Title *</label>
                <input style={inputStyle} value={cardTitle} onChange={e => setCardTitle(e.target.value)} placeholder="e.g. Add POST /users endpoint" required />
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label style={{ fontSize: 10, color: 'var(--ef-muted)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Card Content *</label>
              <textarea
                style={{ ...inputStyle, minHeight: 64, resize: 'vertical', fontFamily: 'inherit' }}
                value={cardContent}
                onChange={e => setCardContent(e.target.value)}
                placeholder="Describe what needs to be built..."
                required
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                type="submit"
                disabled={submitting}
                style={{
                  background: submitting ? 'var(--ef-border)' : 'var(--ef-green)',
                  color: submitting ? 'var(--ef-muted)' : '#000',
                  border: 'none',
                  borderRadius: 4,
                  padding: '7px 16px',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: submitting ? 'not-allowed' : 'pointer',
                  letterSpacing: '0.05em',
                }}
              >
                {submitting ? 'Dispatching…' : 'Dispatch'}
              </button>
              {submitError && <span style={{ color: 'var(--ef-red)', fontSize: 11 }}>{submitError}</span>}
            </div>
            {result && (
              <div style={{
                marginTop: 4,
                padding: '10px 12px',
                background: 'var(--ef-bg)',
                border: '1px solid var(--ef-border)',
                borderRadius: 4,
                fontSize: 11,
              }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
                  <span style={{ color: result.status === 'complete' ? 'var(--ef-green)' : 'var(--ef-yellow)', fontWeight: 600 }}>
                    {result.status.toUpperCase()}
                  </span>
                  <span style={{ color: 'var(--ef-muted)' }}>{result.project_title}</span>
                </div>
                {result.specialist_results.map(sr => {
                  const deliverable = typeof sr.output.deliverable === 'string' ? sr.output.deliverable : '';
                  return (
                    <div key={sr.assignment_id} style={{ marginTop: 4 }}>
                      <div style={{ color: 'var(--ef-muted)', marginBottom: 2 }}>{sr.specialist_type}</div>
                      <div style={{
                        color: 'var(--ef-text-2)',
                        whiteSpace: 'pre-wrap',
                        maxHeight: 120,
                        overflowY: 'auto',
                        fontFamily: 'monospace',
                        fontSize: 10,
                        lineHeight: 1.5,
                      }}>
                        {deliverable.slice(0, 400)}{deliverable.length > 400 ? '…' : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </form>
        </Panel>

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
