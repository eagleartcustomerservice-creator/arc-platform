'use client';

import { useState, useEffect } from 'react';
import api from '../../../shared/lib/api-client';

/* ── Helpers ── */

function formatCents(cents: number): string {
  return `$${(Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function hoursAgo(iso: string): string {
  const h = Math.round((Date.now() - new Date(iso).getTime()) / 3600000);
  if (h < 1) return 'Just now';
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

function statusBadge(status: string): { label: string; classes: string } {
  switch (status) {
    case 'matched': return { label: 'Matched', classes: 'bg-arc-success/15 text-arc-success' };
    case 'variance': return { label: 'Variance', classes: 'bg-arc-danger/15 text-arc-danger' };
    case 'resolved': return { label: 'Resolved', classes: 'bg-arc-info/15 text-arc-info' };
    default: return { label: status, classes: 'bg-arc-bg-3 text-arc-text-2' };
  }
}

/* ── Component ── */

export function ReconciliationDashboard() {
  const [recons, setRecons] = useState<any[]>([]);
  const [stalePayouts, setStalePayouts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [resolveTarget, setResolveTarget] = useState<any | null>(null);
  const [resolveNotes, setResolveNotes] = useState('');

  const fetchData = async () => {
    setLoading(true);
    try {
      const [reconRes, staleRes] = await Promise.all([
        api.reconciliation.recent(),
        api.reconciliation.stalePayouts(),
      ]);
      setRecons((reconRes as any).data?.reconciliations ?? (reconRes as any).reconciliations ?? []);
      setStalePayouts((staleRes as any).data?.stale_payouts ?? (staleRes as any).stale_payouts ?? []);
    } catch {
      // demo data fallback is handled inside api methods
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const handleRunNow = async () => {
    setRunning(true);
    try {
      await api.reconciliation.run();
      await fetchData();
    } catch {
      // ignore
    } finally {
      setRunning(false);
    }
  };

  const handleResolve = async () => {
    if (!resolveTarget) return;
    try {
      await api.reconciliation.resolve(resolveTarget.reconciliation_id, {
        resolved_by: 'ops_admin',
        notes: resolveNotes || 'Resolved via dashboard',
      });
      setResolveTarget(null);
      setResolveNotes('');
      await fetchData();
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin h-8 w-8 border-4 border-arc-info border-t-transparent rounded-full" />
      </div>
    );
  }

  const latest = recons[0];
  const varianceCount = recons.filter((r: any) => r.status === 'variance').length;

  return (
    <div className="space-y-6">
      {/* Latest Reconciliation Card */}
      {latest && (
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-card)] border border-arc-border-1 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-arc-text-1">Latest Reconciliation</h2>
            <span className={`px-2 py-1 text-xs font-semibold rounded-full ${statusBadge(latest.status).classes}`}>
              {statusBadge(latest.status).label}
            </span>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <p className="text-xs text-arc-text-3 uppercase tracking-wide">Date</p>
              <p className="text-sm font-medium text-arc-text-1 mt-1">{latest.reconciliation_date}</p>
            </div>
            <div>
              <p className="text-xs text-arc-text-3 uppercase tracking-wide">Stripe Total</p>
              <p className="text-sm font-mono tabular-nums text-arc-text-1 mt-1">{formatCents(latest.stripe_total_balance_cents)}</p>
            </div>
            <div>
              <p className="text-xs text-arc-text-3 uppercase tracking-wide">Ledger Balance</p>
              <p className="text-sm font-mono tabular-nums text-arc-text-1 mt-1">{formatCents(latest.ledger_balance_cents)}</p>
            </div>
            <div>
              <p className="text-xs text-arc-text-3 uppercase tracking-wide">Variance</p>
              <p className={`text-sm font-mono tabular-nums mt-1 ${latest.variance_cents === 0 ? 'text-arc-success' : 'text-arc-danger'}`}>
                {latest.variance_cents >= 0 ? '+' : '-'}{formatCents(latest.variance_cents)}
                {latest.variance_percentage !== 0 && (
                  <span className="text-xs text-arc-text-3 ml-1">({Math.abs(latest.variance_percentage).toFixed(2)}%)</span>
                )}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Stale Payouts Alert */}
      {stalePayouts.length > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-[var(--arc-radius-card)] p-5">
          <div className="flex items-start gap-3">
            <svg className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 6a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 6zm0 9a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
            </svg>
            <div>
              <p className="text-sm font-semibold text-amber-400">
                {stalePayouts.length} Stale Payout{stalePayouts.length !== 1 ? 's' : ''} Detected
              </p>
              <p className="text-xs text-arc-text-2 mt-1">
                Payout{stalePayouts.length !== 1 ? 's' : ''} stuck in &quot;processing&quot; for &gt;24 hours.
                Oldest: {hoursAgo(stalePayouts[stalePayouts.length - 1]?.executed_at)}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {stalePayouts.map((sp: any) => (
                  <span key={sp.payout_id} className="text-xs bg-amber-500/15 text-amber-400 px-2 py-0.5 rounded font-mono">
                    {sp.payout_id} &mdash; ${sp.amount_usd}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Action Row */}
      <div className="flex items-center justify-between">
        <div className="text-sm text-arc-text-3">
          {recons.length} reconciliation{recons.length !== 1 ? 's' : ''} &middot; {varianceCount} variance{varianceCount !== 1 ? 's' : ''}
        </div>
        <button
          onClick={handleRunNow}
          disabled={running}
          className="px-4 py-2 text-sm font-medium bg-arc-gold-1 text-black rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-colors disabled:opacity-50"
        >
          {running ? 'Running...' : 'Run Reconciliation Now'}
        </button>
      </div>

      {/* History Table */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-card)] border border-arc-border-1 overflow-hidden">
        <div className="px-5 py-4 border-b border-arc-border-1">
          <h2 className="text-sm font-semibold text-arc-text-1">Reconciliation History</h2>
        </div>

        {/* Header */}
        <div className="hidden sm:flex items-center text-xs font-semibold text-arc-text-3 uppercase tracking-wide px-5 py-2 border-b border-arc-border-1">
          <span className="w-28">Date</span>
          <span className="w-32 text-right">Stripe</span>
          <span className="w-32 text-right">Ledger</span>
          <span className="w-28 text-right">Variance</span>
          <span className="flex-1 text-center">Status</span>
          <span className="w-24 text-right">Actions</span>
        </div>

        {recons.length === 0 ? (
          <div className="px-5 py-12 text-center text-arc-text-3 text-sm">No reconciliation records</div>
        ) : (
          recons.map((r: any) => {
            const badge = statusBadge(r.status);
            return (
              <div key={r.reconciliation_id} className="flex flex-col sm:flex-row sm:items-center px-5 py-3 border-b border-arc-border-1 hover:bg-arc-bg-3 transition-colors">
                <span className="w-28 text-sm text-arc-text-2">{r.reconciliation_date}</span>
                <span className="w-32 text-right text-sm font-mono tabular-nums text-arc-text-1">{formatCents(r.stripe_total_balance_cents)}</span>
                <span className="w-32 text-right text-sm font-mono tabular-nums text-arc-text-1">{formatCents(r.ledger_balance_cents)}</span>
                <span className={`w-28 text-right text-sm font-mono tabular-nums ${r.variance_cents === 0 ? 'text-arc-text-3' : 'text-arc-danger'}`}>
                  {r.variance_cents >= 0 ? '+' : '-'}{formatCents(r.variance_cents)}
                </span>
                <span className="flex-1 flex justify-center">
                  <span className={`px-2 py-1 text-xs font-semibold rounded-full ${badge.classes}`}>{badge.label}</span>
                </span>
                <span className="w-24 text-right">
                  {r.status === 'variance' && (
                    <button
                      onClick={() => { setResolveTarget(r); setResolveNotes(''); }}
                      className="text-xs text-arc-gold-1 hover:underline font-medium"
                    >
                      Resolve
                    </button>
                  )}
                  {r.status === 'resolved' && r.resolved_by && (
                    <span className="text-xs text-arc-text-3">{r.resolved_by}</span>
                  )}
                </span>
              </div>
            );
          })
        )}
      </div>

      {/* Resolve Modal */}
      {resolveTarget && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={() => setResolveTarget(null)}>
          <div className="bg-arc-bg-2 rounded-[var(--arc-radius-card)] border border-arc-border-1 max-w-md w-full p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-arc-text-1">Resolve Variance</h3>
              <button onClick={() => setResolveTarget(null)} className="text-arc-text-3 hover:text-arc-text-1 text-xl leading-none">&times;</button>
            </div>
            <p className="text-sm text-arc-text-2 mb-2">
              Reconciliation: {resolveTarget.reconciliation_date}
            </p>
            <p className="text-sm text-arc-danger font-mono mb-4">
              Variance: {resolveTarget.variance_cents >= 0 ? '+' : '-'}{formatCents(resolveTarget.variance_cents)}
            </p>
            <label className="block text-xs font-semibold text-arc-text-3 uppercase mb-1">Notes</label>
            <textarea
              value={resolveNotes}
              onChange={(e) => setResolveNotes(e.target.value)}
              placeholder="Explain the variance resolution..."
              className="w-full bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-sm text-arc-text-1 p-3 mb-4 min-h-[80px] placeholder:text-arc-text-3"
            />
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setResolveTarget(null)}
                className="px-4 py-2 text-sm text-arc-text-2 hover:text-arc-text-1 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleResolve}
                className="px-4 py-2 text-sm font-medium bg-arc-gold-1 text-black rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-colors"
              >
                Mark Resolved
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default ReconciliationDashboard;
