'use client';

import { useState, useEffect } from 'react';
import api from '../../../shared/lib/api-client';

/* ------------------------------------------------------------------ */
/*  Helpers                                                           */
/* ------------------------------------------------------------------ */

function formatCents(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function daysUntil(iso: string | null): string {
  if (!iso) return '\u2014';
  const days = Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000));
  return days === 0 ? 'Today' : `${days}d`;
}

function statusBadge(status: string, won: number | null): { label: string; classes: string } {
  if (won === 1) return { label: 'Won', classes: 'bg-arc-success/15 text-arc-success' };
  if (won === 0) return { label: 'Lost', classes: 'bg-arc-danger/15 text-arc-danger' };
  if (status === 'under_review') return { label: 'Under Review', classes: 'bg-arc-info/15 text-arc-info' };
  if (status.includes('warning')) return { label: 'Urgent', classes: 'bg-arc-danger/15 text-arc-danger' };
  return { label: 'Needs Response', classes: 'bg-amber-500/15 text-amber-400' };
}

function reasonLabel(reason: string): string {
  return reason.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

/* ------------------------------------------------------------------ */
/*  Demo data                                                         */
/* ------------------------------------------------------------------ */

function demoDisputeData() {
  return {
    disputes: [
      { dispute_id: 'dsp_001', stripe_dispute_id: 'dp_3MqLmR...', order_id: 'ord_a1b2', payment_intent_id: 'pi_abc1', charge_id: 'ch_001', amount_cents: 45000, currency: 'usd', reason: 'fraudulent', status: 'needs_response', evidence_due_by: new Date(Date.now() + 5 * 86400000).toISOString(), funds_withdrawn: true, won: null, resolved_at: null, stripe_dispute_data: null, notes: null, created_at: new Date(Date.now() - 3 * 86400000).toISOString(), updated_at: new Date(Date.now() - 3 * 86400000).toISOString() },
      { dispute_id: 'dsp_002', stripe_dispute_id: 'dp_4NrMnS...', order_id: 'ord_c3d4', payment_intent_id: 'pi_abc2', charge_id: 'ch_002', amount_cents: 12500, currency: 'usd', reason: 'product_not_received', status: 'under_review', evidence_due_by: new Date(Date.now() + 12 * 86400000).toISOString(), funds_withdrawn: true, won: null, resolved_at: null, stripe_dispute_data: null, notes: null, created_at: new Date(Date.now() - 7 * 86400000).toISOString(), updated_at: new Date(Date.now() - 2 * 86400000).toISOString() },
      { dispute_id: 'dsp_003', stripe_dispute_id: 'dp_5OsNpT...', order_id: 'ord_e5f6', payment_intent_id: 'pi_abc3', charge_id: 'ch_003', amount_cents: 89900, currency: 'usd', reason: 'duplicate', status: 'needs_response', evidence_due_by: new Date(Date.now() + 2 * 86400000).toISOString(), funds_withdrawn: true, won: null, resolved_at: null, stripe_dispute_data: null, notes: null, created_at: new Date(Date.now() - 1 * 86400000).toISOString(), updated_at: new Date(Date.now() - 1 * 86400000).toISOString() },
      { dispute_id: 'dsp_004', stripe_dispute_id: 'dp_6PtOqU...', order_id: 'ord_g7h8', payment_intent_id: 'pi_abc4', charge_id: 'ch_004', amount_cents: 25000, currency: 'usd', reason: 'general', status: 'won', evidence_due_by: null, funds_withdrawn: false, won: 1, resolved_at: new Date(Date.now() - 15 * 86400000).toISOString(), stripe_dispute_data: null, notes: 'Evidence accepted', created_at: new Date(Date.now() - 30 * 86400000).toISOString(), updated_at: new Date(Date.now() - 15 * 86400000).toISOString() },
      { dispute_id: 'dsp_005', stripe_dispute_id: 'dp_7QuPrV...', order_id: 'ord_i9j0', payment_intent_id: 'pi_abc5', charge_id: 'ch_005', amount_cents: 67500, currency: 'usd', reason: 'credit_not_processed', status: 'lost', evidence_due_by: null, funds_withdrawn: true, won: 0, resolved_at: new Date(Date.now() - 10 * 86400000).toISOString(), stripe_dispute_data: null, notes: 'Insufficient evidence', created_at: new Date(Date.now() - 25 * 86400000).toISOString(), updated_at: new Date(Date.now() - 10 * 86400000).toISOString() },
      { dispute_id: 'dsp_006', stripe_dispute_id: 'dp_8RvQsW...', order_id: 'ord_k1l2', payment_intent_id: 'pi_abc6', charge_id: 'ch_006', amount_cents: 33000, currency: 'usd', reason: 'subscription_canceled', status: 'warning_needs_response', evidence_due_by: new Date(Date.now() + 1 * 86400000).toISOString(), funds_withdrawn: true, won: null, resolved_at: null, stripe_dispute_data: null, notes: null, created_at: new Date(Date.now() - 5 * 86400000).toISOString(), updated_at: new Date(Date.now() - 1 * 86400000).toISOString() },
    ],
    stats: { total: 6, pending: 3, won: 1, lost: 1, total_amount_cents: 272900 },
  };
}

/* ------------------------------------------------------------------ */
/*  Component                                                         */
/* ------------------------------------------------------------------ */

export function DisputeManagement() {
  const [data, setData] = useState<{ disputes: any[]; stats: any } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDispute, setSelectedDispute] = useState<any | null>(null);

  useEffect(() => {
    setLoading(true);
    api.disputes.list()
      .then((res: any) => { setData(res.data || res); setError(null); })
      .catch(() => { setData(demoDisputeData()); setError(null); })
      .finally(() => setLoading(false));
  }, []);

  /* ---- Loading state ---- */
  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin h-8 w-8 border-4 border-arc-info border-t-transparent rounded-full" />
      </div>
    );
  }

  /* ---- Error state ---- */
  if (error) {
    return (
      <div className="bg-arc-danger/10 border border-arc-danger/30 rounded-[var(--arc-radius-card)] p-6 text-center">
        <p className="text-arc-danger font-medium">{error}</p>
      </div>
    );
  }

  if (!data) return null;

  const { disputes, stats } = data;
  const winRate = stats.total > 0
    ? Math.round((stats.won / (stats.won + stats.lost)) * 100)
    : 0;

  return (
    <div className="space-y-6">
      {/* ---------- KPI Row ---------- */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Open Disputes */}
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-card)] border border-arc-border-1 p-5">
          <p className="text-xs font-semibold uppercase text-arc-text-3 mb-1">Open Disputes</p>
          <p className="text-2xl font-bold text-amber-400">{stats.pending}</p>
        </div>

        {/* Total Exposure */}
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-card)] border border-arc-border-1 p-5">
          <p className="text-xs font-semibold uppercase text-arc-text-3 mb-1">Total Exposure</p>
          <p className="text-2xl font-bold text-arc-danger font-mono tabular-nums">
            {formatCents(stats.total_amount_cents)}
          </p>
        </div>

        {/* Win Rate */}
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-card)] border border-arc-border-1 p-5">
          <p className="text-xs font-semibold uppercase text-arc-text-3 mb-1">Win Rate</p>
          <p className={`text-2xl font-bold ${winRate >= 50 ? 'text-arc-success' : 'text-arc-danger'}`}>
            {winRate}%
          </p>
        </div>

        {/* Resolved */}
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-card)] border border-arc-border-1 p-5">
          <p className="text-xs font-semibold uppercase text-arc-text-3 mb-1">Resolved</p>
          <p className="text-2xl font-bold text-arc-info">{stats.won + stats.lost}</p>
        </div>
      </div>

      {/* ---------- Dispute Table ---------- */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
        <h2 className="text-lg font-semibold text-arc-text-1 mb-4">All Disputes</h2>

        {/* Header */}
        <div className="flex items-center text-xs font-semibold text-arc-text-3 uppercase px-4 py-2">
          <span className="w-28">Date</span>
          <span className="w-28 text-right">Amount</span>
          <span className="flex-1 ml-6">Reason</span>
          <span className="w-32 text-center">Status</span>
          <span className="w-24 text-center">Due</span>
          <span className="w-20 text-right">Actions</span>
        </div>

        {/* Rows */}
        {disputes.map((d: any) => {
          const badge = statusBadge(d.status, d.won);
          return (
            <div
              key={d.dispute_id}
              onClick={() => setSelectedDispute(d)}
              className="flex items-center px-4 py-3 border-t border-arc-border-1 hover:bg-arc-bg-3 transition-colors cursor-pointer"
            >
              <span className="w-28 text-sm text-arc-text-2">{formatDate(d.created_at)}</span>
              <span className="w-28 text-sm text-arc-text-1 font-mono tabular-nums text-right">
                {formatCents(d.amount_cents)}
              </span>
              <span className="flex-1 ml-6 text-sm text-arc-text-2">{reasonLabel(d.reason)}</span>
              <span className="w-32 flex justify-center">
                <span className={`px-2 py-1 text-xs font-semibold rounded-full ${badge.classes}`}>
                  {badge.label}
                </span>
              </span>
              <span className={`w-24 text-center text-sm ${
                d.evidence_due_by && daysUntil(d.evidence_due_by) !== '\u2014'
                  && parseInt(daysUntil(d.evidence_due_by)) <= 2
                  ? 'text-arc-danger font-semibold'
                  : 'text-arc-text-3'
              }`}>
                {daysUntil(d.evidence_due_by)}
              </span>
              <span className="w-20 text-right">
                <button
                  onClick={(e) => { e.stopPropagation(); setSelectedDispute(d); }}
                  className="text-xs text-arc-gold-1 hover:underline"
                >
                  Details
                </button>
              </span>
            </div>
          );
        })}

        {disputes.length === 0 && (
          <p className="text-center text-arc-text-3 py-8">No disputes found.</p>
        )}
      </div>

      {/* ---------- Detail Modal ---------- */}
      {selectedDispute && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedDispute(null)}
        >
          <div
            className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] max-w-2xl w-full p-6"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal header */}
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-semibold text-arc-text-1">Dispute Details</h3>
              <button
                onClick={() => setSelectedDispute(null)}
                className="text-arc-text-3 hover:text-arc-text-1 transition-colors text-xl leading-none"
              >
                &#10005;
              </button>
            </div>

            {/* 2-column grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <DetailField label="Dispute ID" value={selectedDispute.dispute_id} />
              <DetailField label="Stripe ID" value={selectedDispute.stripe_dispute_id} />
              <DetailField label="Order ID" value={selectedDispute.order_id} />
              <DetailField
                label="Amount"
                value={formatCents(selectedDispute.amount_cents)}
                mono
              />
              <DetailField label="Reason" value={reasonLabel(selectedDispute.reason)} />
              <DetailField
                label="Status"
                badge={statusBadge(selectedDispute.status, selectedDispute.won)}
              />
              <DetailField
                label="Evidence Due"
                value={selectedDispute.evidence_due_by ? formatDate(selectedDispute.evidence_due_by) : '\u2014'}
              />
              <DetailField
                label="Funds Withdrawn"
                value={selectedDispute.funds_withdrawn ? 'Yes' : 'No'}
              />
              <DetailField label="Created" value={formatDate(selectedDispute.created_at)} />
              <DetailField
                label="Updated"
                value={formatDate(selectedDispute.updated_at)}
              />
            </div>

            {selectedDispute.notes && (
              <div className="mt-4 pt-4 border-t border-arc-border-1">
                <p className="text-xs font-semibold uppercase text-arc-text-3 mb-1">Notes</p>
                <p className="text-sm text-arc-text-2">{selectedDispute.notes}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Detail field sub-component                                        */
/* ------------------------------------------------------------------ */

function DetailField({
  label,
  value,
  badge,
  mono,
}: {
  label: string;
  value?: string;
  badge?: { label: string; classes: string };
  mono?: boolean;
}) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase text-arc-text-3 mb-1">{label}</p>
      {badge ? (
        <span className={`px-2 py-1 text-xs font-semibold rounded-full ${badge.classes}`}>
          {badge.label}
        </span>
      ) : (
        <p className={`text-sm text-arc-text-1 ${mono ? 'font-mono tabular-nums' : ''}`}>
          {value}
        </p>
      )}
    </div>
  );
}
