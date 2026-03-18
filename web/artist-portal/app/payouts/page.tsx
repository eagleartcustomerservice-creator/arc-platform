'use client';

import { useState } from 'react';
import Link from 'next/link';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import useSessionAuth from '@arc/shared/hooks/useSessionAuth';
import type { PayoutDashboard, ConnectVerificationState } from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

/* ── Helpers ───────────────────────────────────────────────────── */

function formatUsd(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatUsdFromDollars(usd: number): string {
  return `$${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/* ── Connect Status Banner ─────────────────────────────────────── */

const CONNECT_STATUS_MAP: Record<ConnectVerificationState, { label: string; color: string; bg: string; border: string; message: string; icon?: string }> = {
  not_started: {
    label: 'Not Connected',
    color: 'text-arc-gold-1',
    bg: 'bg-arc-gold-dim',
    border: 'border-arc-gold-1/30',
    message: 'Connect your Stripe account to receive payouts directly to your bank.',
  },
  pending_onboarding: {
    label: 'Setup Incomplete',
    color: 'text-arc-warning',
    bg: 'bg-arc-warning/10',
    border: 'border-arc-warning/30',
    message: 'Your Stripe setup is incomplete. Resume onboarding to enable payouts.',
  },
  restricted: {
    label: 'Verification Pending',
    color: 'text-blue-400',
    bg: 'bg-blue-500/10',
    border: 'border-blue-500/30',
    message: 'Stripe is reviewing your account. Payouts will be enabled once verification is complete.',
  },
  verified: {
    label: 'Active',
    color: 'text-arc-success',
    bg: 'bg-arc-success/10',
    border: 'border-arc-success/30',
    message: 'Your Stripe account is verified and ready to receive payouts.',
  },
  disabled: {
    label: 'Disabled',
    color: 'text-arc-danger',
    bg: 'bg-arc-danger/10',
    border: 'border-arc-danger/30',
    message: 'Your Stripe account has been disabled. Please contact support.',
  },
};

function ConnectBanner({ dashboard, onStartOnboarding, isOnboarding }: {
  dashboard: PayoutDashboard;
  onStartOnboarding: () => void;
  isOnboarding: boolean;
}) {
  const state = dashboard.connect_status.verification_state;
  const status = CONNECT_STATUS_MAP[state] || CONNECT_STATUS_MAP.not_started;

  return (
    <div className={`${status.bg} border ${status.border} rounded-[var(--arc-radius-panel)] p-5`}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span className={`inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] ${status.color}`}>
              {state === 'verified' && (
                <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z" clipRule="evenodd" /></svg>
              )}
              Stripe Connect: {status.label}
            </span>
          </div>
          <p className="mt-1.5 text-sm text-arc-text-2">{status.message}</p>
          {dashboard.connect_status.stripe_account_id && (
            <p className="mt-1 text-[0.6rem] text-arc-text-3 font-mono">
              Account: {dashboard.connect_status.stripe_account_id}
            </p>
          )}
        </div>
        {(state === 'not_started' || state === 'pending_onboarding') && (
          <button
            onClick={onStartOnboarding}
            disabled={isOnboarding}
            className="shrink-0 px-4 py-2 rounded-[var(--arc-radius-button)] bg-arc-gold-1 text-arc-black text-sm font-semibold hover:bg-arc-gold-2 transition-colors disabled:opacity-50"
          >
            {isOnboarding ? 'Connecting...' : state === 'not_started' ? 'Connect Payment Method' : 'Resume Setup'}
          </button>
        )}
      </div>
    </div>
  );
}

/* ── Payout Request Modal ──────────────────────────────────────── */

function PayoutRequestModal({ dashboard, onClose, onSuccess }: {
  dashboard: PayoutDashboard;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [step, setStep] = useState<'confirm' | 'processing' | 'success' | 'error'>('confirm');
  const [error, setError] = useState<string | null>(null);

  const pendingCents = dashboard.earnings.pending_balance_cents;

  const handleRequest = async () => {
    setStep('processing');
    setError(null);
    try {
      await api.payouts.requestPayout({ person_id: dashboard.person_id });
      setStep('success');
      setTimeout(() => { onSuccess(); onClose(); }, 2500);
    } catch (err: any) {
      setError(err?.message || 'Payout request failed. Please try again.');
      setStep('error');
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-xl w-full max-w-md mx-4">
        <div className="px-6 py-5 border-b border-arc-border-1 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-arc-text-1">Request Payout</h3>
          {step !== 'processing' && (
            <button onClick={onClose} className="text-arc-text-3 hover:text-arc-text-1 transition-colors">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          )}
        </div>
        <div className="px-6 py-5 space-y-4">
          {step === 'success' ? (
            <div className="flex flex-col items-center py-4 gap-3">
              <div className="w-16 h-16 rounded-full bg-arc-success/15 flex items-center justify-center">
                <svg className="w-8 h-8 text-arc-success" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              </div>
              <p className="text-sm font-medium text-arc-success">Payout requested successfully!</p>
              <p className="text-xs text-arc-text-3">Funds will arrive in 2-3 business days.</p>
            </div>
          ) : step === 'processing' ? (
            <div className="flex flex-col items-center py-6 gap-3">
              <svg className="animate-spin h-10 w-10" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
                <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
              </svg>
              <p className="text-sm text-arc-text-2">Processing your payout request...</p>
            </div>
          ) : (
            <>
              <div className="bg-arc-bg-3/50 rounded-[var(--arc-radius-card)] p-4 space-y-3">
                <div className="flex justify-between text-sm">
                  <span className="text-arc-text-3">Payout Amount</span>
                  <span className="text-lg font-bold text-arc-gold-1 font-mono tabular-nums">{formatUsd(pendingCents)}</span>
                </div>
                <div className="h-px bg-arc-border-1" />
                <div className="flex justify-between text-sm">
                  <span className="text-arc-text-3">Destination</span>
                  <span className="text-arc-text-1">
                    {dashboard.connect_status.stripe_account_id
                      ? `Stripe (...${dashboard.connect_status.stripe_account_id.slice(-4)})`
                      : 'Stripe Express Account'}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-arc-text-3">Estimated Arrival</span>
                  <span className="text-arc-text-1">2-3 business days</span>
                </div>
              </div>
              {error && (
                <div className="px-3 py-2 rounded bg-arc-danger/10 border border-arc-danger/30 text-sm text-arc-danger">{error}</div>
              )}
              <p className="text-xs text-arc-text-3">
                Your full available balance will be transferred to your connected Stripe account.
                This action cannot be undone once processing begins.
              </p>
            </>
          )}
        </div>
        {(step === 'confirm' || step === 'error') && (
          <div className="px-6 py-4 border-t border-arc-border-1 flex justify-end gap-3">
            <button onClick={onClose} className="px-4 py-2 rounded-[var(--arc-radius-button)] text-sm text-arc-text-2 hover:bg-arc-bg-3 transition-colors">Cancel</button>
            <button
              onClick={handleRequest}
              className="px-5 py-2 rounded-[var(--arc-radius-button)] bg-arc-gold-1 text-arc-black text-sm font-semibold hover:bg-arc-gold-2 transition-colors"
            >
              {step === 'error' ? 'Try Again' : `Confirm Payout ${formatUsd(pendingCents)}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Payout Status Pill ────────────────────────────────────────── */

function StatusPill({ status }: { status: string }) {
  const map: Record<string, { bg: string; text: string }> = {
    pending: { bg: 'bg-amber-500/15', text: 'text-amber-400' },
    processing: { bg: 'bg-blue-500/15', text: 'text-blue-400' },
    paid: { bg: 'bg-arc-success/15', text: 'text-arc-success' },
    completed: { bg: 'bg-arc-success/15', text: 'text-arc-success' },
    failed: { bg: 'bg-arc-danger/15', text: 'text-arc-danger' },
  };
  const s = map[status] || map.pending;
  return (
    <span className={`inline-flex px-2 py-0.5 rounded-full text-[0.65rem] font-semibold uppercase tracking-wider ${s.bg} ${s.text}`}>
      {status}
    </span>
  );
}

/* ── Main Page ─────────────────────────────────────────────────── */

export default function PayoutsPage() {
  const { actor } = useSessionAuth();
  const artistId = actor?.actor_person_id || '';
  const [showPayoutModal, setShowPayoutModal] = useState(false);
  const [isOnboarding, setIsOnboarding] = useState(false);

  // Always call the API — demo data is returned when no auth token
  const { data: dashboard, isLoading, error, refetch } = useApi(
    () => api.payouts.dashboard(artistId || 'demo'),
    [artistId],
  );

  const handleStartOnboarding = async () => {
    if (!artistId) {
      alert('Please sign in to connect your Stripe account.');
      return;
    }
    setIsOnboarding(true);
    try {
      const result = await api.payouts.connectOnboard({
        person_id: artistId,
        return_url: `${window.location.origin}/payouts/connect/return`,
        refresh_url: `${window.location.origin}/payouts/connect/refresh`,
      });
      window.location.href = result.onboarding_url;
    } catch (err: any) {
      setIsOnboarding(false);
      alert(err?.message || 'Failed to start Stripe onboarding');
    }
  };

  /* ── Safe accessors with defaults ───────────── */
  const connectStatus = dashboard?.connect_status ?? {
    connected: false,
    verification_state: 'not_started' as ConnectVerificationState,
    onboarding_complete: false,
    payouts_enabled: false,
    charges_enabled: false,
  };
  const earnings = dashboard?.earnings ?? { total_earned_usd: 0, total_paid_usd: 0, pending_balance_usd: 0, pending_balance_cents: 0 };
  const readiness = dashboard?.payout_readiness ?? { eligible: false, reason: 'stripe_not_connected' as const, minimum_cents: 2500 };
  const recentPayouts = dashboard?.recent_payouts ?? [];
  const payoutSchedule = dashboard?.payout_schedule ?? 'manual';
  const freezeStatus = (dashboard as any)?.freeze_status ?? { frozen: false, freeze_count: 0, total_frozen_cents: 0, reasons: [] };

  return (
    <div className="space-y-[var(--arc-section-gap)]">
      <header>
        <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight">Payouts</h1>
        <p className="text-sm text-arc-text-3 mt-1">Manage your payment method, request payouts, and track history</p>
      </header>

      {/* Loading */}
      {isLoading && (
        <div className="space-y-4">
          {/* Skeleton: Connect banner */}
          <div className="h-20 rounded-[var(--arc-radius-panel)] bg-arc-bg-2 border border-arc-border-1 animate-pulse" />
          {/* Skeleton: KPI cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-32 rounded-[var(--arc-radius-card)] bg-arc-bg-2 border border-arc-border-1 animate-pulse" />
            ))}
          </div>
          {/* Skeleton: Recent payouts */}
          <div className="h-48 rounded-[var(--arc-radius-panel)] bg-arc-bg-2 border border-arc-border-1 animate-pulse" />
        </div>
      )}

      {/* Error */}
      {error && !isLoading && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {error}
          <button onClick={() => refetch?.()} className="ml-3 underline hover:no-underline">Retry</button>
        </div>
      )}

      {!isLoading && (
        <>
          {/* Connect Status Banner */}
          <ConnectBanner
            dashboard={dashboard ?? {
              person_id: artistId || 'demo',
              connect_status: connectStatus,
              earnings,
              payout_readiness: readiness,
              recent_payouts: recentPayouts,
              payout_schedule: payoutSchedule,
            }}
            onStartOnboarding={handleStartOnboarding}
            isOnboarding={isOnboarding}
          />

          {/* Freeze Status Banner */}
          {freezeStatus.frozen && (
            <div className="bg-arc-danger/10 border border-arc-danger/30 rounded-[var(--arc-radius-card)] p-5">
              <div className="flex items-start gap-3">
                <svg className="w-5 h-5 text-arc-danger shrink-0 mt-0.5" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M10 1a.75.75 0 01.75.75v1.5a.75.75 0 01-1.5 0v-1.5A.75.75 0 0110 1zM5.05 3.05a.75.75 0 011.06 0l1.062 1.06A.75.75 0 016.11 5.173L5.05 4.11a.75.75 0 010-1.06zm9.9 0a.75.75 0 010 1.06l-1.06 1.062a.75.75 0 01-1.062-1.061l1.061-1.06a.75.75 0 011.06 0zM3 8a.75.75 0 01.75-.75h1.5a.75.75 0 010 1.5h-1.5A.75.75 0 013 8zm11 0a.75.75 0 01.75-.75h1.5a.75.75 0 010 1.5h-1.5A.75.75 0 0114 8zm-8.95 5.89a.75.75 0 010-1.061l1.06-1.06a.75.75 0 011.06 1.06l-1.06 1.06a.75.75 0 01-1.06 0zm9.9 0a.75.75 0 01-1.06 0l-1.062-1.06a.75.75 0 011.061-1.062l1.06 1.061a.75.75 0 010 1.06zM10 14a.75.75 0 01.75.75v1.5a.75.75 0 01-1.5 0v-1.5A.75.75 0 0110 14zM10 5a3 3 0 100 6 3 3 0 000-6zm-5 3a5 5 0 1110 0 5 5 0 01-10 0z" clipRule="evenodd" />
                </svg>
                <div>
                  <p className="text-sm font-semibold text-arc-danger">Payouts Temporarily Frozen</p>
                  <p className="text-xs text-arc-text-2 mt-1">
                    {formatUsd(freezeStatus.total_frozen_cents)} held due to: {freezeStatus.reasons.join(', ').replace(/_/g, ' ')}.
                    Payouts will resume once the hold is resolved.
                  </p>
                  <a
                    href="mailto:support@efaarc.com"
                    className="text-xs text-arc-gold-1 hover:underline mt-2 inline-block"
                  >
                    Contact Support &rarr;
                  </a>
                </div>
              </div>
            </div>
          )}

          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* Available for Payout */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5 shadow-card">
              <p className="text-xs font-medium uppercase tracking-[0.06em] text-arc-text-3">Available for Payout</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-arc-gold-1">
                {formatUsd(earnings.pending_balance_cents)}
              </p>
              {readiness.eligible ? (
                <button
                  onClick={() => setShowPayoutModal(true)}
                  className="mt-3 w-full px-3 py-2 rounded-[var(--arc-radius-button)] bg-arc-gold-1 text-arc-black text-xs font-semibold hover:bg-arc-gold-2 transition-colors"
                >
                  Request Payout
                </button>
              ) : (
                <p className="mt-2 text-[0.65rem] text-arc-text-3">
                  {readiness.reason === 'stripe_not_connected' && 'Connect Stripe to request payouts'}
                  {readiness.reason === 'stripe_not_verified' && 'Complete Stripe verification first'}
                  {readiness.reason === 'below_minimum' && `Minimum payout: ${formatUsd(readiness.minimum_cents)}`}
                  {readiness.reason === 'ready' && ''}
                </p>
              )}
            </div>

            {/* Total Earned */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5 shadow-card">
              <p className="text-xs font-medium uppercase tracking-[0.06em] text-arc-text-3">Total Earned</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-arc-text-1">
                {formatUsdFromDollars(earnings.total_earned_usd ?? 0)}
              </p>
              <p className="mt-2 text-[0.65rem] text-arc-text-3">Lifetime earnings from all sales &amp; royalties</p>
            </div>

            {/* Total Paid Out */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5 shadow-card">
              <p className="text-xs font-medium uppercase tracking-[0.06em] text-arc-text-3">Total Paid Out</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-arc-text-1">
                {formatUsdFromDollars(earnings.total_paid_usd ?? 0)}
              </p>
              <p className="mt-2 text-[0.65rem] text-arc-text-3">Successfully transferred to your account</p>
            </div>
          </div>

          {/* Recent Payouts */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
            <div className="px-5 py-4 border-b border-arc-border-1 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-arc-text-1">Recent Payouts</h2>
              <Link href="/payouts/history" className="text-xs font-medium text-arc-gold-1 hover:text-arc-gold-2 transition-colors">
                View All &rarr;
              </Link>
            </div>
            {recentPayouts.length > 0 ? (
              <div className="divide-y divide-arc-border-1">
                {recentPayouts.map((payout) => (
                  <div key={payout.earning_id} className="flex items-center justify-between px-5 py-3 hover:bg-arc-bg-3/40 transition-colors">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <StatusPill status={payout.payout_status} />
                        <span className="text-xs text-arc-text-3">{formatDate(payout.created_at)}</span>
                      </div>
                      {payout.payout_reference && (
                        <p className="text-[0.65rem] text-arc-text-3 font-mono truncate max-w-[220px]">{payout.payout_reference}</p>
                      )}
                    </div>
                    <span className="text-sm font-semibold font-mono tabular-nums text-arc-text-1 shrink-0 ml-4">
                      {formatUsdFromDollars(payout.net_earnings_usd)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="px-5 py-12 text-center">
                <svg className="mx-auto w-10 h-10 text-arc-text-3/40 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75M15 10.5a3 3 0 11-6 0 3 3 0 016 0zm3 0h.008v.008H18V10.5zm-12 0h.008v.008H6V10.5z" /></svg>
                <p className="text-sm text-arc-text-3">No payouts yet</p>
                <p className="text-xs text-arc-text-3/60 mt-1">Start selling to earn your first payout</p>
              </div>
            )}
          </div>

          {/* Quick Settings */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel p-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-arc-text-1">Payout Settings</h2>
                <p className="mt-1 text-xs text-arc-text-3">
                  Schedule: <span className="capitalize text-arc-text-2">{payoutSchedule}</span>
                  {' '}&middot;{' '}
                  Minimum: <span className="text-arc-text-2">{formatUsd(readiness.minimum_cents)}</span>
                </p>
              </div>
              <Link
                href="/payouts/settings"
                className="px-3 py-1.5 rounded-[var(--arc-radius-button)] border border-arc-border-2 text-xs font-medium text-arc-text-2 hover:bg-arc-bg-3 transition-colors"
              >
                Edit Settings
              </Link>
            </div>
          </div>

          {/* Payout Request Modal */}
          {showPayoutModal && dashboard && (
            <PayoutRequestModal
              dashboard={dashboard}
              onClose={() => setShowPayoutModal(false)}
              onSuccess={() => refetch?.()}
            />
          )}
        </>
      )}
    </div>
  );
}
