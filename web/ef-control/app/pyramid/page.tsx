'use client';
import { useState } from 'react';
import { efApi, PyramidItem, PyramidResult } from '../../lib/ef-api';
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

const CARD_STATE_COLOR: Record<string, string> = {
  VERIFIED:      'var(--ef-green)',
  LOW_CONFIDENCE:'var(--ef-yellow)',
  QUARANTINED:   'var(--ef-red)',
  UNVERIFIABLE:  'var(--ef-muted)',
};

export default function PyramidPage() {
  const [inputs, setInputs]           = useState('');
  const [destination, setDestination] = useState<'personal_canvas' | 'enterprise_fleet'>('personal_canvas');
  const [submitting, setSubmitting]   = useState(false);
  const [result, setResult]           = useState<PyramidResult | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const lines = inputs.split('\n').map(l => l.trim()).filter(Boolean);
    if (!lines.length) return;
    setSubmitting(true);
    setResult(null);
    setSubmitError(null);
    try {
      const res = await efApi.submitPyramid({ inputs: lines, destination });
      setResult(res);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <Topbar section="Pyramid Pipeline" />
      <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16, overflowY: 'auto', flex: 1 }}>

        <Panel title="Run Pipeline" tag="T0 → T6">
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label style={{ fontSize: 10, color: 'var(--ef-muted)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                Inputs — one per line *
              </label>
              <textarea
                style={{ ...inputStyle, minHeight: 100, resize: 'vertical', fontFamily: 'inherit' }}
                value={inputs}
                onChange={e => setInputs(e.target.value)}
                placeholder={'Implement JWT middleware for the API gateway\nDesign the user schema with roles and permissions'}
                required
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ fontSize: 10, color: 'var(--ef-muted)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Destination</label>
                <select style={{ ...inputStyle, width: 'auto' }} value={destination} onChange={e => setDestination(e.target.value as typeof destination)}>
                  <option value="personal_canvas">Personal Canvas</option>
                  <option value="enterprise_fleet">Enterprise Fleet</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={submitting}
                style={{
                  marginTop: 14,
                  background: submitting ? 'var(--ef-border)' : 'var(--ef-green)',
                  color: submitting ? 'var(--ef-muted)' : '#000',
                  border: 'none', borderRadius: 4,
                  padding: '7px 16px', fontSize: 12, fontWeight: 600,
                  cursor: submitting ? 'not-allowed' : 'pointer',
                  letterSpacing: '0.05em',
                }}
              >
                {submitting ? 'Processing…' : 'Run'}
              </button>
              {submitError && <span style={{ color: 'var(--ef-red)', fontSize: 11, marginTop: 14 }}>{submitError}</span>}
            </div>
          </form>
        </Panel>

        {result && (
          <>
            <Panel title="Verified Items" tag={`${result.item_count} items · session ${result.session_id}`}>
              <div>
                {result.items.map((item: PyramidItem, i: number) => (
                  <div key={i} style={{
                    padding: '8px 0',
                    borderBottom: i < result.items.length - 1 ? '1px solid var(--ef-border)' : undefined,
                    display: 'flex', flexDirection: 'column', gap: 4,
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{
                        fontSize: 9, padding: '1px 6px', borderRadius: 3,
                        background: 'var(--ef-border)',
                        color: CARD_STATE_COLOR[item.card_state] ?? 'var(--ef-muted)',
                        fontWeight: 600, letterSpacing: '0.08em',
                      }}>
                        {item.card_state}
                      </span>
                      <span style={{ fontSize: 10, color: 'var(--ef-muted)' }}>{item.domain}</span>
                      <span style={{ fontSize: 10, color: 'var(--ef-muted)' }}>·</span>
                      <span style={{ fontSize: 10, color: 'var(--ef-muted)' }}>
                        {(item.confidence * 100).toFixed(0)}% confidence
                      </span>
                      {item.urgency === 'high' && (
                        <span style={{ fontSize: 9, color: 'var(--ef-red)', fontWeight: 600 }}>URGENT</span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--ef-text-2)' }}>{item.text}</div>
                    {item.source && (
                      <div style={{ fontSize: 10, color: 'var(--ef-muted)' }}>↳ {item.source}</div>
                    )}
                  </div>
                ))}
              </div>
            </Panel>

            <Panel title="Dispatch Result">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
                <div style={{ display: 'flex', gap: 10 }}>
                  <span style={{ color: 'var(--ef-muted)', width: 100 }}>Status</span>
                  <span style={{ color: result.dispatch.status === 'delivered' ? 'var(--ef-green)' : 'var(--ef-red)', fontWeight: 600 }}>
                    {result.dispatch.status.toUpperCase()}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <span style={{ color: 'var(--ef-muted)', width: 100 }}>Destination</span>
                  <span style={{ color: 'var(--ef-text-2)' }}>{result.dispatch.destination}</span>
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <span style={{ color: 'var(--ef-muted)', width: 100 }}>Output ID</span>
                  <span style={{ color: 'var(--ef-text-2)', fontFamily: 'monospace', fontSize: 11 }}>{result.dispatch.output_id}</span>
                </div>
                {result.dispatch.inbox_path && (
                  <div style={{ display: 'flex', gap: 10 }}>
                    <span style={{ color: 'var(--ef-muted)', width: 100 }}>Canvas Path</span>
                    <span style={{ color: 'var(--ef-text-2)', fontSize: 10, fontFamily: 'monospace' }}>{result.dispatch.inbox_path}</span>
                  </div>
                )}
                {result.dispatch.fleet_result_id && (
                  <div style={{ display: 'flex', gap: 10 }}>
                    <span style={{ color: 'var(--ef-muted)', width: 100 }}>Fleet Result</span>
                    <span style={{ color: 'var(--ef-text-2)', fontFamily: 'monospace', fontSize: 11 }}>{result.dispatch.fleet_result_id}</span>
                  </div>
                )}
              </div>
            </Panel>
          </>
        )}
      </div>
    </>
  );
}
