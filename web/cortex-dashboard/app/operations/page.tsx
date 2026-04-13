'use client';

import { useState, useEffect } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { KpiCard } from '@arc/shared/components/KpiCard';
import { usePolling } from '../../hooks/usePolling';
import { useEventStream } from '../../hooks/useEventStream';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

type Tab = 'fleet' | 'poq' | 'email';

export default function OperationsPage() {
  const [tab, setTab] = useState<Tab>('fleet');

  const tabs: { key: Tab; label: string }[] = [
    { key: 'fleet', label: 'Fleet & Diagnostics' },
    { key: 'poq', label: 'PoQ Certificates' },
    { key: 'email', label: 'Email Queue' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display">Operations Center</h1>
        <p className="mt-1 text-sm text-arc-text-3">Fleet diagnostics, proof-of-quality certificates, and email queue management</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-arc-border-1">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={[
              'px-4 py-2 text-sm font-medium border-b-2 transition-colors -mb-px',
              tab === t.key
                ? 'border-arc-gold-1 text-arc-gold-1'
                : 'border-transparent text-arc-text-3 hover:text-arc-text-1',
            ].join(' ')}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'fleet' && <FleetTab />}
      {tab === 'poq' && <PoqTab />}
      {tab === 'email' && <EmailTab />}
    </div>
  );
}

/* ── Fleet & Diagnostics Tab ───────────────────────────── */
function FleetTab() {
  const { data: fleetData, refresh: refreshFleet } = usePolling(() => api.cortex.printerFleet(), 10000);
  const [diagResult, setDiagResult] = useState<any>(null);
  const [diagLoading, setDiagLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { latest } = useEventStream();
  useEffect(() => {
    if (latest?.type === 'fleet:updated') refreshFleet();
  }, [latest]); // eslint-disable-line react-hooks/exhaustive-deps

  const printers: any[] = fleetData?.printers ?? [];

  const gradeColor = (grade: string) => {
    switch (grade) {
      case 'A': return 'bg-arc-success/10 text-arc-success border-arc-success/20';
      case 'B': return 'bg-arc-gold-dim text-arc-gold-1 border-arc-gold-border';
      case 'C': return 'bg-arc-warning/10 text-arc-warning border-arc-warning/20';
      default: return 'bg-arc-danger/10 text-arc-danger border-arc-danger/20';
    }
  };

  const handleDiagnose = async (printerId: string) => {
    setDiagLoading(printerId);
    setError(null);
    try {
      const res = await api.cortex.diagnose(printerId);
      setDiagResult(res);
    } catch (err: unknown) {
      setError((err as Error).message ?? 'Diagnosis failed');
    } finally {
      setDiagLoading(null);
    }
  };

  const handleCaseFile = async (printerId: string) => {
    setDiagLoading(printerId);
    setError(null);
    try {
      const res = await api.cortex.caseFile(printerId);
      setDiagResult(res);
    } catch (err: unknown) {
      setError((err as Error).message ?? 'Case file failed');
    } finally {
      setDiagLoading(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <KpiCard label="Total Printers" value={printers.length} />
        <KpiCard label="At Risk (C/D/F)" value={printers.filter((p) => !['A', 'B'].includes(p.risk_grade)).length} />
        <KpiCard label="Open Incidents" value={printers.reduce((sum: number, p: any) => sum + (p.open_incidents ?? 0), 0)} />
      </div>

      {error && (
        <div className="p-3 bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] text-sm text-arc-danger">{error}</div>
      )}

      {/* Printer Fleet Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {printers.map((p: any) => (
          <div key={p.printer_id} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
            <div className="flex items-start justify-between mb-3">
              <p className="text-sm font-semibold text-arc-text-1 font-mono truncate">{p.printer_id}</p>
              <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${gradeColor(p.risk_grade)}`}>
                {p.risk_grade}
              </span>
            </div>
            <div className="space-y-1 text-xs mb-3">
              <div className="flex justify-between">
                <span className="text-arc-text-3">Risk Score</span>
                <span className="text-arc-text-1 font-mono">{p.risk_score?.toFixed(1) ?? '-'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-arc-text-3">Calibration Age</span>
                <span className="text-arc-text-1 font-mono">{p.calibration_age_days !== undefined ? `${p.calibration_age_days}d` : '-'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-arc-text-3">Drift dE</span>
                <span className="text-arc-text-1 font-mono">{p.drift_delta_e?.toFixed(2) ?? '-'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-arc-text-3">Open Incidents</span>
                <span className="text-arc-text-1 font-mono">{p.open_incidents ?? 0}</span>
              </div>
            </div>
            {/* Score bar */}
            <div className="h-1.5 w-full bg-arc-bg-3 rounded-full overflow-hidden mb-3">
              <div
                className="h-full bg-arc-gold-1 rounded-full"
                style={{ width: `${Math.min(100, p.risk_score ?? 0)}%` }}
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => handleDiagnose(p.printer_id)}
                disabled={diagLoading === p.printer_id}
                className="flex-1 px-3 py-1.5 text-xs font-medium rounded bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border hover:bg-arc-gold-border transition-colors disabled:opacity-40"
              >
                {diagLoading === p.printer_id ? '...' : 'Diagnose'}
              </button>
              <button
                onClick={() => handleCaseFile(p.printer_id)}
                disabled={diagLoading === p.printer_id}
                className="flex-1 px-3 py-1.5 text-xs font-medium rounded bg-arc-bg-3 text-arc-text-2 border border-arc-border-1 hover:bg-arc-bg-2 transition-colors disabled:opacity-40"
              >
                Case File
              </button>
            </div>
          </div>
        ))}
        {printers.length === 0 && (
          <p className="text-sm text-arc-text-3 col-span-full">No printers in fleet</p>
        )}
      </div>

      {/* Diagnostic / Case File Result */}
      {diagResult && (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3">
              {diagResult.caseFile ? 'Case File' : 'Diagnostic Result'}
            </h2>
            <button
              onClick={() => setDiagResult(null)}
              className="text-xs text-arc-text-3 hover:text-arc-text-1 transition-colors"
            >
              Dismiss
            </button>
          </div>
          <pre className="text-xs text-arc-text-2 overflow-x-auto max-h-64 bg-arc-bg-3 p-3 rounded-[var(--arc-radius-button)]">
            {JSON.stringify(diagResult, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}

/* ── PoQ Certificates Tab ──────────────────────────────── */
function PoqTab() {
  const [jobId, setJobId] = useState('');
  const [certId, setCertId] = useState('');
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async () => {
    if (!jobId.trim()) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await api.cortex.poqGenerate(jobId.trim());
      setResult(res);
    } catch (err: unknown) {
      setError((err as Error).message ?? 'Generation failed');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async () => {
    if (!certId.trim()) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await api.cortex.poqVerify(certId.trim());
      setResult(res);
    } catch (err: unknown) {
      setError((err as Error).message ?? 'Verification failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Generate */}
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Generate Certificate</h2>
          <div className="flex gap-2">
            <input
              type="text"
              value={jobId}
              onChange={(e) => setJobId(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleGenerate()}
              placeholder="Job ID..."
              className="flex-1 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-4 py-2.5 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1"
            />
            <button
              onClick={handleGenerate}
              disabled={loading || !jobId.trim()}
              className="px-6 py-2.5 text-sm font-medium rounded-[var(--arc-radius-button)] bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border hover:bg-arc-gold-border transition-colors disabled:opacity-40"
            >
              Generate
            </button>
          </div>
        </div>

        {/* Verify */}
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Verify Certificate</h2>
          <div className="flex gap-2">
            <input
              type="text"
              value={certId}
              onChange={(e) => setCertId(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleVerify()}
              placeholder="Certificate ID..."
              className="flex-1 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-4 py-2.5 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1"
            />
            <button
              onClick={handleVerify}
              disabled={loading || !certId.trim()}
              className="px-6 py-2.5 text-sm font-medium rounded-[var(--arc-radius-button)] bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border hover:bg-arc-gold-border transition-colors disabled:opacity-40"
            >
              Verify
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] text-sm text-arc-danger">{error}</div>
      )}

      {result && (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3">Result</h2>
            <button
              onClick={() => setResult(null)}
              className="text-xs text-arc-text-3 hover:text-arc-text-1 transition-colors"
            >
              Dismiss
            </button>
          </div>
          {result.certificate && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
              <KpiCard label="Certificate ID" value={(result.certificate.certificate_id ?? '').slice(0, 8)} />
              <KpiCard label="Status" value={result.certificate.status ?? result.verification?.status ?? '-'} />
              <KpiCard label="Quality Score" value={result.certificate.quality_score?.toFixed(1) ?? '-'} />
              <KpiCard label="Job ID" value={(result.certificate.job_id ?? '').slice(0, 8)} />
            </div>
          )}
          <details>
            <summary className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 cursor-pointer">Raw Response</summary>
            <pre className="mt-3 text-xs text-arc-text-2 overflow-x-auto max-h-48 bg-arc-bg-3 p-3 rounded-[var(--arc-radius-button)]">
              {JSON.stringify(result, null, 2)}
            </pre>
          </details>
        </div>
      )}
    </div>
  );
}

/* ── Email Queue Tab ───────────────────────────────────── */
function EmailTab() {
  const { data: queueData, refresh: refreshQueue } = usePolling(() => api.cortex.emailQueue(50), 10000);
  const { data: draftsData, refresh: refreshDrafts } = usePolling(() => api.cortex.emailDrafts(), 15000);

  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [context, setContext] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const { latest } = useEventStream();
  useEffect(() => {
    if (latest?.type === 'email:queued' || latest?.type === 'email:sent') {
      refreshQueue();
      refreshDrafts();
    }
  }, [latest]); // eslint-disable-line react-hooks/exhaustive-deps

  const queue: any[] = queueData?.items ?? queueData?.queue ?? [];
  const drafts: any[] = draftsData?.drafts ?? [];

  const handleDraft = async () => {
    if (!to.trim() || !subject.trim()) return;
    setSending(true);
    setError(null);
    setSuccess(false);
    try {
      await api.cortex.emailDraft(to.trim(), subject.trim(), body, context || undefined);
      setSuccess(true);
      setTo('');
      setSubject('');
      setBody('');
      setContext('');
      refreshDrafts();
    } catch (err: unknown) {
      setError((err as Error).message ?? 'Draft creation failed');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <KpiCard label="Queue Size" value={queue.length} />
        <KpiCard label="Drafts" value={drafts.length} />
        <KpiCard label="Sent (recent)" value={queue.filter((q: any) => q.status === 'sent').length} />
      </div>

      {/* Compose Draft */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Compose Draft</h2>
        <div className="space-y-3 max-w-xl">
          <input
            type="text"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="To..."
            className="w-full bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-4 py-2.5 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1"
          />
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject..."
            className="w-full bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-4 py-2.5 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1"
          />
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Body..."
            rows={4}
            className="w-full bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-card)] px-4 py-2.5 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1 resize-y"
          />
          <input
            type="text"
            value={context}
            onChange={(e) => setContext(e.target.value)}
            placeholder="Context (optional)..."
            className="w-full bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-4 py-2.5 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1"
          />
          <button
            onClick={handleDraft}
            disabled={sending || !to.trim() || !subject.trim()}
            className="px-6 py-2.5 text-sm font-medium rounded-[var(--arc-radius-button)] bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border hover:bg-arc-gold-border transition-colors disabled:opacity-40"
          >
            {sending ? 'Creating...' : 'Create Draft'}
          </button>

          {error && (
            <div className="p-3 bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] text-sm text-arc-danger">{error}</div>
          )}
          {success && (
            <div className="p-3 bg-arc-success/10 border border-arc-success/20 rounded-[var(--arc-radius-button)] text-sm text-arc-success">
              Draft created successfully
            </div>
          )}
        </div>
      </div>

      {/* Email Queue Table */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Queue ({queue.length})</h2>
        {queue.length === 0 ? (
          <p className="text-sm text-arc-text-3">Queue is empty</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-arc-text-3 border-b border-arc-border-1">
                  <th className="pb-2 pr-4">To</th>
                  <th className="pb-2 pr-4">Subject</th>
                  <th className="pb-2 pr-4">Status</th>
                  <th className="pb-2">Queued</th>
                </tr>
              </thead>
              <tbody>
                {queue.map((item: any, i: number) => (
                  <tr key={item.email_id ?? i} className="border-b border-arc-border-1 last:border-b-0">
                    <td className="py-2 pr-4 text-xs text-arc-text-2 truncate max-w-[150px]">{item.to ?? item.recipient ?? '-'}</td>
                    <td className="py-2 pr-4 text-xs text-arc-text-1 truncate max-w-[200px]">{item.subject ?? '-'}</td>
                    <td className="py-2 pr-4">
                      <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        item.status === 'sent'
                          ? 'bg-arc-success/10 text-arc-success border-arc-success/20'
                          : item.status === 'failed'
                          ? 'bg-arc-danger/10 text-arc-danger border-arc-danger/20'
                          : 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1'
                      }`}>
                        {item.status ?? 'queued'}
                      </span>
                    </td>
                    <td className="py-2 text-xs text-arc-text-3">{item.created_at ? new Date(item.created_at).toLocaleString() : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Drafts */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Drafts ({drafts.length})</h2>
        {drafts.length === 0 ? (
          <p className="text-sm text-arc-text-3">No drafts</p>
        ) : (
          <div className="space-y-2">
            {drafts.map((d: any, i: number) => (
              <div key={d.draft_id ?? i} className="p-3 bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)]">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-arc-text-1 font-medium">{d.subject ?? 'Untitled'}</p>
                  <span className="text-[10px] text-arc-text-3">{d.to ?? d.recipient}</span>
                </div>
                <p className="text-xs text-arc-text-3 mt-1 line-clamp-2">{d.body ?? d.preview ?? ''}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
