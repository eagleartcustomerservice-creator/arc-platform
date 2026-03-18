'use client';

import { useState, useEffect, useCallback, type FormEvent } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UsageReport {
  id: string;
  license_id: string;
  period_start: string;
  period_end: string;
  usage_count: number;
  revenue_generated: number;
  evidence_hash: string;
  submitted_at: string;
  status: string;
}

export default function UsageReportsPage() {
  const [reports, setReports] = useState<UsageReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    license_id: '',
    period_start: '',
    period_end: '',
    usage_count: '',
    revenue_generated: '',
    notes: '',
  });

  const token = typeof window !== 'undefined' ? localStorage.getItem('arc_token') : null;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const fetchReports = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/portal/licensing/usage-reports`, { headers });
      const data = await res.json();
      if (data.ok) setReports(data.data || []);
    } catch { /* */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchReports(); }, [fetchReports]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch(`${API_URL}/portal/licensing/usage-reports`, {
        method: 'POST', headers,
        body: JSON.stringify({
          license_id: form.license_id,
          period_start: form.period_start,
          period_end: form.period_end,
          usage_count: parseInt(form.usage_count) || 0,
          revenue_generated: parseFloat(form.revenue_generated) || 0,
          notes: form.notes,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        setShowForm(false);
        setForm({ license_id: '', period_start: '', period_end: '', usage_count: '', revenue_generated: '', notes: '' });
        fetchReports();
      }
    } catch { /* */ }
    finally { setSubmitting(false); }
  }

  const totalUsage = reports.reduce((s, r) => s + (r.usage_count || 0), 0);
  const totalRevenue = reports.reduce((s, r) => s + (r.revenue_generated || 0), 0);

  return (
    <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8 lg:py-24">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-10">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-arc-gold-1 mb-3">Licensing Hub</p>
          <h1 className="text-3xl font-bold font-display text-arc-text-1 tracking-tight">Usage Reports</h1>
          <p className="mt-2 text-base text-arc-text-2">Submit and track licensing usage with evidence-hashed proof.</p>
        </div>
        <button onClick={() => setShowForm(!showForm)} className="inline-flex items-center px-5 py-2.5 text-sm font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-colors shadow-[var(--arc-shadow-gold-glow)]">
          {showForm ? 'Cancel' : '+ Submit Report'}
        </button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-8">
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4">
          <p className="text-xs text-arc-text-3 mb-1">Reports Filed</p>
          <p className="text-2xl font-bold text-arc-text-1 font-mono">{reports.length}</p>
        </div>
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4">
          <p className="text-xs text-arc-text-3 mb-1">Total Usage</p>
          <p className="text-2xl font-bold text-arc-gold-1 font-mono">{totalUsage.toLocaleString()}</p>
        </div>
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4">
          <p className="text-xs text-arc-text-3 mb-1">Revenue Generated</p>
          <p className="text-2xl font-bold text-[#2D8A5E] font-mono">${totalRevenue.toLocaleString()}</p>
        </div>
      </div>

      {/* Submit form */}
      {showForm && (
        <form onSubmit={handleSubmit} className="rounded-[var(--arc-radius-panel)] border border-arc-gold-border bg-arc-bg-2 p-6 mb-8 space-y-4">
          <h2 className="text-sm font-semibold text-arc-text-1">New Usage Report</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-arc-text-2 mb-1.5">License ID *</label>
              <input type="text" required value={form.license_id} onChange={(e) => setForm((f) => ({ ...f, license_id: e.target.value }))} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors" placeholder="lic_..." />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Period Start *</label>
                <input type="date" required value={form.period_start} onChange={(e) => setForm((f) => ({ ...f, period_start: e.target.value }))} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none transition-colors" />
              </div>
              <div>
                <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Period End *</label>
                <input type="date" required value={form.period_end} onChange={(e) => setForm((f) => ({ ...f, period_end: e.target.value }))} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none transition-colors" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Usage Count *</label>
              <input type="number" required min={0} value={form.usage_count} onChange={(e) => setForm((f) => ({ ...f, usage_count: e.target.value }))} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors" placeholder="0" />
            </div>
            <div>
              <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Revenue Generated ($)</label>
              <input type="number" step="0.01" min={0} value={form.revenue_generated} onChange={(e) => setForm((f) => ({ ...f, revenue_generated: e.target.value }))} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors" placeholder="0.00" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Notes</label>
            <textarea rows={3} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors resize-none" placeholder="Additional context about this reporting period..." />
          </div>
          <button type="submit" disabled={submitting} className="px-6 py-2.5 text-sm font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
            {submitting ? 'Submitting...' : 'Submit Report'}
          </button>
        </form>
      )}

      {/* Reports list */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-20 rounded-[var(--arc-radius-card)] bg-arc-bg-2 border border-arc-border-1 animate-pulse" />
          ))}
        </div>
      ) : reports.length === 0 ? (
        <div className="text-center py-20">
          <p className="text-sm text-arc-text-2">No usage reports filed yet</p>
          <p className="text-xs text-arc-text-3 mt-1">Submit your first report to begin compliance tracking</p>
        </div>
      ) : (
        <div className="space-y-3">
          {reports.map((r) => (
            <div key={r.id} className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <p className="text-sm font-semibold text-arc-text-1 font-mono">#{r.id.slice(0, 8)}</p>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-arc-success/20 text-[#2D8A5E]">Filed</span>
                </div>
                <p className="text-xs text-arc-text-3">
                  {new Date(r.period_start).toLocaleDateString()} — {new Date(r.period_end).toLocaleDateString()}
                </p>
              </div>
              <div className="flex items-center gap-6 shrink-0">
                <div className="text-right">
                  <p className="text-[10px] text-arc-text-3 uppercase">Usage</p>
                  <p className="text-sm font-semibold text-arc-text-1 font-mono">{r.usage_count.toLocaleString()}</p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] text-arc-text-3 uppercase">Revenue</p>
                  <p className="text-sm font-semibold text-arc-gold-1 font-mono">${(r.revenue_generated || 0).toLocaleString()}</p>
                </div>
                {r.evidence_hash && (
                  <div className="text-right">
                    <p className="text-[10px] text-arc-text-3 uppercase">Evidence Hash</p>
                    <p className="text-xs font-mono text-arc-text-2 truncate max-w-[120px]" title={r.evidence_hash}>{r.evidence_hash.slice(0, 16)}...</p>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
