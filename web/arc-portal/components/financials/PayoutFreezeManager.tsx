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

function daysSince(iso: string): string {
  const d = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
  if (d === 0) return 'Today';
  if (d === 1) return '1 day';
  return `${d} days`;
}

function reasonBadge(reason: string): { label: string; classes: string } {
  switch (reason) {
    case 'refund_clawback': return { label: 'Refund Clawback', classes: 'bg-arc-danger/15 text-arc-danger' };
    case 'dispute_loss': return { label: 'Dispute Loss', classes: 'bg-amber-500/15 text-amber-400' };
    case 'compliance_hold': return { label: 'Compliance Hold', classes: 'bg-arc-info/15 text-arc-info' };
    case 'manual': return { label: 'Manual', classes: 'bg-arc-bg-3 text-arc-text-2' };
    default: return { label: reason, classes: 'bg-arc-bg-3 text-arc-text-2' };
  }
}

/* ── Component ── */

export function PayoutFreezeManager() {
  const [freezes, setFreezes] = useState<any[]>([]);
  const [totalFrozen, setTotalFrozen] = useState(0);
  const [loading, setLoading] = useState(true);

  // Lift modal
  const [liftTarget, setLiftTarget] = useState<any | null>(null);
  const [liftNotes, setLiftNotes] = useState('');
  const [lifting, setLifting] = useState(false);

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ person_id: '', amount_dollars: '', reason: 'manual', notes: '' });
  const [creating, setCreating] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const res: any = await api.freezes.list();
      const data = res.data || res;
      setFreezes(data.freezes ?? []);
      setTotalFrozen(data.total_frozen_cents ?? 0);
    } catch {
      // demo data fallback handled by api client
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const handleLift = async () => {
    if (!liftTarget) return;
    setLifting(true);
    try {
      await api.freezes.lift(liftTarget.freeze_id, liftNotes || undefined);
      setLiftTarget(null);
      setLiftNotes('');
      await fetchData();
    } catch {
      // ignore
    } finally {
      setLifting(false);
    }
  };

  const handleCreate = async () => {
    const amountCents = Math.round(parseFloat(createForm.amount_dollars || '0') * 100);
    if (!createForm.person_id || amountCents < 1) return;
    setCreating(true);
    try {
      await api.freezes.create({
        person_id: createForm.person_id,
        amount_cents: amountCents,
        reason: createForm.reason,
        notes: createForm.notes || undefined,
      });
      setShowCreate(false);
      setCreateForm({ person_id: '', amount_dollars: '', reason: 'manual', notes: '' });
      await fetchData();
    } catch {
      // ignore
    } finally {
      setCreating(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin h-8 w-8 border-4 border-arc-info border-t-transparent rounded-full" />
      </div>
    );
  }

  const activeFreezes = freezes.filter((f: any) => f.status === 'active');

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-card)] border border-arc-border-1 p-5">
          <p className="text-xs font-semibold uppercase text-arc-text-3 mb-1">Active Freezes</p>
          <p className={`text-2xl font-bold ${activeFreezes.length > 0 ? 'text-arc-danger' : 'text-arc-success'}`}>
            {activeFreezes.length}
          </p>
        </div>
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-card)] border border-arc-border-1 p-5">
          <p className="text-xs font-semibold uppercase text-arc-text-3 mb-1">Total Frozen</p>
          <p className="text-2xl font-bold text-arc-danger font-mono tabular-nums">{formatCents(totalFrozen)}</p>
        </div>
      </div>

      {/* Action Row */}
      <div className="flex justify-end">
        <button
          onClick={() => setShowCreate(true)}
          className="px-4 py-2 text-sm font-medium bg-arc-gold-1 text-black rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-colors"
        >
          + Create Manual Freeze
        </button>
      </div>

      {/* Freeze Table */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-card)] border border-arc-border-1 overflow-hidden">
        <div className="px-5 py-4 border-b border-arc-border-1">
          <h2 className="text-sm font-semibold text-arc-text-1">Payout Freezes</h2>
        </div>

        {/* Header */}
        <div className="hidden sm:flex items-center text-xs font-semibold text-arc-text-3 uppercase tracking-wide px-5 py-2 border-b border-arc-border-1">
          <span className="w-40">Artist</span>
          <span className="w-36">Reason</span>
          <span className="w-28 text-right">Amount</span>
          <span className="w-24">Since</span>
          <span className="w-20">Duration</span>
          <span className="flex-1" />
          <span className="w-20 text-right">Actions</span>
        </div>

        {freezes.length === 0 ? (
          <div className="px-5 py-12 text-center text-arc-text-3 text-sm">
            No payout freezes &mdash; all clear
          </div>
        ) : (
          freezes.map((f: any) => {
            const badge = reasonBadge(f.reason);
            const isActive = f.status === 'active';
            return (
              <div key={f.freeze_id} className={`flex flex-col sm:flex-row sm:items-center px-5 py-3 border-b border-arc-border-1 hover:bg-arc-bg-3 transition-colors ${!isActive ? 'opacity-50' : ''}`}>
                <span className="w-40 text-sm text-arc-text-1 font-medium truncate">{f.artist_name || f.person_id}</span>
                <span className="w-36">
                  <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${badge.classes}`}>{badge.label}</span>
                </span>
                <span className="w-28 text-right text-sm font-mono tabular-nums text-arc-text-1">{formatCents(f.amount_cents)}</span>
                <span className="w-24 text-xs text-arc-text-2">{formatDate(f.created_at)}</span>
                <span className="w-20 text-xs text-arc-text-3">{daysSince(f.created_at)}</span>
                <span className="flex-1" />
                <span className="w-20 text-right">
                  {isActive ? (
                    <button
                      onClick={() => { setLiftTarget(f); setLiftNotes(''); }}
                      className="text-xs text-arc-gold-1 hover:underline font-medium"
                    >
                      Lift
                    </button>
                  ) : (
                    <span className="text-xs text-arc-success">Lifted</span>
                  )}
                </span>
              </div>
            );
          })
        )}
      </div>

      {/* Notes Section */}
      {freezes.some((f: any) => f.notes) && (
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-card)] border border-arc-border-1 p-5">
          <h3 className="text-xs font-semibold text-arc-text-3 uppercase tracking-wide mb-3">Freeze Notes</h3>
          <div className="space-y-2">
            {freezes.filter((f: any) => f.notes).map((f: any) => (
              <div key={f.freeze_id} className="text-sm">
                <span className="text-arc-text-2 font-medium">{f.artist_name || f.person_id}:</span>{' '}
                <span className="text-arc-text-3">{f.notes}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Lift Freeze Modal */}
      {liftTarget && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={() => setLiftTarget(null)}>
          <div className="bg-arc-bg-2 rounded-[var(--arc-radius-card)] border border-arc-border-1 max-w-md w-full p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-arc-text-1">Lift Payout Freeze</h3>
              <button onClick={() => setLiftTarget(null)} className="text-arc-text-3 hover:text-arc-text-1 text-xl leading-none">&times;</button>
            </div>
            <p className="text-sm text-arc-text-2 mb-1">
              Artist: <span className="text-arc-text-1 font-medium">{liftTarget.artist_name || liftTarget.person_id}</span>
            </p>
            <p className="text-sm text-arc-text-2 mb-1">
              Reason: <span className={`px-2 py-0.5 text-xs font-semibold rounded-full ${reasonBadge(liftTarget.reason).classes}`}>{reasonBadge(liftTarget.reason).label}</span>
            </p>
            <p className="text-sm text-arc-text-2 mb-4">
              Amount: <span className="font-mono text-arc-text-1">{formatCents(liftTarget.amount_cents)}</span>
            </p>
            <label className="block text-xs font-semibold text-arc-text-3 uppercase mb-1">Notes</label>
            <textarea
              value={liftNotes}
              onChange={(e) => setLiftNotes(e.target.value)}
              placeholder="Reason for lifting freeze..."
              className="w-full bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-sm text-arc-text-1 p-3 mb-4 min-h-[80px] placeholder:text-arc-text-3"
            />
            <div className="flex justify-end gap-3">
              <button onClick={() => setLiftTarget(null)} className="px-4 py-2 text-sm text-arc-text-2 hover:text-arc-text-1 transition-colors">Cancel</button>
              <button
                onClick={handleLift}
                disabled={lifting}
                className="px-4 py-2 text-sm font-medium bg-arc-success text-black rounded-[var(--arc-radius-button)] hover:bg-arc-success/80 transition-colors disabled:opacity-50"
              >
                {lifting ? 'Lifting...' : 'Confirm Lift'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Freeze Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={() => setShowCreate(false)}>
          <div className="bg-arc-bg-2 rounded-[var(--arc-radius-card)] border border-arc-border-1 max-w-md w-full p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-arc-text-1">Create Manual Freeze</h3>
              <button onClick={() => setShowCreate(false)} className="text-arc-text-3 hover:text-arc-text-1 text-xl leading-none">&times;</button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-arc-text-3 uppercase mb-1">Person ID</label>
                <input
                  type="text"
                  value={createForm.person_id}
                  onChange={(e) => setCreateForm({ ...createForm, person_id: e.target.value })}
                  placeholder="person_..."
                  className="w-full bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-sm text-arc-text-1 p-3 placeholder:text-arc-text-3"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-arc-text-3 uppercase mb-1">Amount (USD)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={createForm.amount_dollars}
                  onChange={(e) => setCreateForm({ ...createForm, amount_dollars: e.target.value })}
                  placeholder="0.00"
                  className="w-full bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-sm text-arc-text-1 p-3 font-mono placeholder:text-arc-text-3"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-arc-text-3 uppercase mb-1">Reason</label>
                <select
                  value={createForm.reason}
                  onChange={(e) => setCreateForm({ ...createForm, reason: e.target.value })}
                  className="w-full bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-sm text-arc-text-1 p-3"
                >
                  <option value="manual">Manual</option>
                  <option value="compliance_hold">Compliance Hold</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-arc-text-3 uppercase mb-1">Notes</label>
                <textarea
                  value={createForm.notes}
                  onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })}
                  placeholder="Reason for freeze..."
                  className="w-full bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-sm text-arc-text-1 p-3 min-h-[80px] placeholder:text-arc-text-3"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm text-arc-text-2 hover:text-arc-text-1 transition-colors">Cancel</button>
              <button
                onClick={handleCreate}
                disabled={creating || !createForm.person_id || !createForm.amount_dollars}
                className="px-4 py-2 text-sm font-medium bg-arc-danger text-white rounded-[var(--arc-radius-button)] hover:bg-arc-danger/80 transition-colors disabled:opacity-50"
              >
                {creating ? 'Creating...' : 'Freeze Payouts'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default PayoutFreezeManager;
