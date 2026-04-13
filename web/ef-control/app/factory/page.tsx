'use client';
import { useState } from 'react';
import { usePolling } from '../../lib/usePolling';
import { efApi, FactoryJob, FactoryResult } from '../../lib/ef-api';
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

const ROLE_ICONS: Record<string, string> = {
  builder:  '⚙',
  engineer: '⊞',
  designer: '◈',
};

const STATUS_COLOR: Record<string, string> = {
  complete: 'var(--ef-green)',
  fail:     'var(--ef-red)',
};

export default function FactoryPage() {
  const { data, loading, error, refresh } = usePolling(() => efApi.factory(), 5000);

  const [taskType, setTaskType]     = useState<'build' | 'engineer' | 'design'>('build');
  const [jobTitle, setJobTitle]     = useState('');
  const [jobDesc, setJobDesc]       = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult]         = useState<FactoryResult | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!jobTitle.trim() || !jobDesc.trim()) return;
    setSubmitting(true);
    setResult(null);
    setSubmitError(null);
    try {
      const res = await efApi.submitFactory({
        job_id: `job_${Date.now()}`,
        task_type: taskType,
        payload: { title: jobTitle.trim(), description: jobDesc.trim() },
      });
      setResult(res);
      setJobTitle('');
      setJobDesc('');
      refresh();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  const formatTs = (ts: string | null | undefined) => {
    if (!ts) return '—';
    try { return new Date(ts).toLocaleString(); } catch { return '—'; }
  };

  const formatDuration = (ms: number | null | undefined) => {
    if (!ms) return '—';
    return ms > 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`;
  };

  return (
    <>
      <Topbar section="Factory Jobs" />
      <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16, overflowY: 'auto', flex: 1 }}>

        {/* Submit form */}
        <Panel title="New Factory Job">
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: 8 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ fontSize: 10, color: 'var(--ef-muted)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Task Type</label>
                <select style={inputStyle} value={taskType} onChange={e => setTaskType(e.target.value as 'build' | 'engineer' | 'design')}>
                  <option value="build">⚙ Build</option>
                  <option value="engineer">⊞ Engineer</option>
                  <option value="design">◈ Design</option>
                </select>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ fontSize: 10, color: 'var(--ef-muted)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Title *</label>
                <input style={inputStyle} value={jobTitle} onChange={e => setJobTitle(e.target.value)} placeholder="e.g. Auth middleware component" required />
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label style={{ fontSize: 10, color: 'var(--ef-muted)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Description *</label>
              <textarea
                style={{ ...inputStyle, minHeight: 72, resize: 'vertical', fontFamily: 'inherit' }}
                value={jobDesc}
                onChange={e => setJobDesc(e.target.value)}
                placeholder="Describe the job in detail..."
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
                  border: 'none', borderRadius: 4,
                  padding: '7px 16px', fontSize: 12, fontWeight: 600,
                  cursor: submitting ? 'not-allowed' : 'pointer',
                  letterSpacing: '0.05em',
                }}
              >
                {submitting ? 'Running…' : 'Run Job'}
              </button>
              {submitError && <span style={{ color: 'var(--ef-red)', fontSize: 11 }}>{submitError}</span>}
            </div>

            {result && (
              <div style={{
                marginTop: 4, padding: '10px 12px',
                background: 'var(--ef-bg)', border: '1px solid var(--ef-border)', borderRadius: 4,
                fontSize: 11,
              }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
                  <span style={{ color: STATUS_COLOR[result.result.status] ?? 'var(--ef-muted)', fontWeight: 600 }}>
                    {result.result.status.toUpperCase()}
                  </span>
                  <span style={{ color: 'var(--ef-muted)' }}>{result.role_type}</span>
                  <span style={{ color: 'var(--ef-muted)' }}>·</span>
                  <span style={{ color: 'var(--ef-muted)' }}>{formatDuration(result.result.duration_ms)}</span>
                </div>
                {typeof result.result.output.deliverable === 'string' && result.result.output.deliverable && (
                  <div style={{
                    color: 'var(--ef-text-2)', whiteSpace: 'pre-wrap',
                    maxHeight: 160, overflowY: 'auto',
                    fontFamily: 'monospace', fontSize: 10, lineHeight: 1.5,
                  }}>
                    {(result.result.output.deliverable as string).slice(0, 500)}
                    {(result.result.output.deliverable as string).length > 500 ? '…' : ''}
                  </div>
                )}
              </div>
            )}
          </form>
        </Panel>

        {/* Job history */}
        {loading && !data ? (
          <div style={{ color: 'var(--ef-text-2)' }}>Loading…</div>
        ) : error ? (
          <div style={{ color: 'var(--ef-red)' }}>{error}</div>
        ) : data ? (
          <Panel title="Job History" tag={`${data.count} jobs`}>
            <div>
              {data.jobs.length === 0 ? (
                <span style={{ color: 'var(--ef-muted)', fontSize: 12 }}>No factory jobs recorded.</span>
              ) : data.jobs.map((job: FactoryJob, index: number) => (
                <div
                  key={job.record_id ?? `job-${index}`}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '8px 0',
                    borderBottom: index < data.jobs.length - 1 ? '1px solid var(--ef-border)' : undefined,
                  }}
                >
                  <span style={{ width: 14, textAlign: 'center', color: 'var(--ef-muted)', fontSize: 13 }}>
                    {ROLE_ICONS[job.role_type ?? ''] ?? '◦'}
                  </span>
                  <span style={{ fontSize: 10, color: 'var(--ef-muted)', width: 60, flexShrink: 0 }}>
                    {job.role_type ?? '—'}
                  </span>
                  <span style={{ fontSize: 10, padding: '1px 5px', borderRadius: 3, background: 'var(--ef-border)', color: STATUS_COLOR[job.status ?? ''] ?? 'var(--ef-muted)' }}>
                    {job.status ?? '—'}
                  </span>
                  <span style={{ color: 'var(--ef-muted)', fontSize: 10 }}>
                    {formatDuration(job.duration_ms)}
                  </span>
                  <span style={{ flex: 1 }} />
                  <span style={{ color: 'var(--ef-muted)', fontSize: 11 }}>
                    {formatTs(job.timestamp)}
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
