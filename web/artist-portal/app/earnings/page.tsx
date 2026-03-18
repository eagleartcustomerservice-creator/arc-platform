'use client';

import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import useSessionAuth from '@arc/shared/hooks/useSessionAuth';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

export default function EarningsPage() {
  const { actor } = useSessionAuth();
  const artistId = actor?.actor_person_id || '';

  const { data: earnings, isLoading, error } = useApi(
    () => (artistId ? api.financials.earnings(artistId) : Promise.resolve(null)),
    [artistId]
  );

  const totalEarned = earnings?.total_earned_cents ?? 0;
  const totalPaid = earnings?.total_paid_out_cents ?? 0;
  const pending = earnings?.pending_cents ?? 0;
  const transactions = earnings?.transactions ?? [];

  return (
    <div className="space-y-[var(--arc-section-gap)]">
      <header>
        <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight">
          Earnings
        </h1>
        <p className="text-sm text-arc-text-3 mt-1">
          Revenue from your authenticated artworks
        </p>
      </header>

      {/* Loading */}
      {isLoading && (
        <div className="flex items-center justify-center h-48">
          <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
            <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {error}
        </div>
      )}

      {!isLoading && !error && (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5 shadow-card">
              <p className="text-xs font-medium uppercase tracking-[0.06em] text-arc-text-3">Total Earned</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-arc-gold-1">
                ${(totalEarned / 100).toFixed(2)}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5 shadow-card">
              <p className="text-xs font-medium uppercase tracking-[0.06em] text-arc-text-3">Paid Out</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-arc-text-1">
                ${(totalPaid / 100).toFixed(2)}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5 shadow-card">
              <p className="text-xs font-medium uppercase tracking-[0.06em] text-arc-text-3">Pending</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-arc-warning">
                ${(pending / 100).toFixed(2)}
              </p>
            </div>
          </div>

          {/* Transaction History */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
            <div className="px-5 py-4 border-b border-arc-border-1">
              <h2 className="text-sm font-semibold text-arc-text-1">Transaction History</h2>
            </div>

            {transactions.length > 0 ? (
              <div className="divide-y divide-arc-border-1">
                {transactions.map((tx) => (
                  <div
                    key={tx.transaction_id}
                    className="flex items-center justify-between px-5 py-3 hover:bg-arc-bg-3/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm text-arc-text-1">{tx.description || tx.event_type}</p>
                      <p className="text-xs text-arc-text-3 mt-0.5">
                        {tx.created_at ? new Date(tx.created_at).toLocaleString() : ''}
                      </p>
                    </div>
                    <span
                      className={`text-sm font-semibold font-mono tabular-nums shrink-0 ml-4 ${
                        tx.amount_cents >= 0 ? 'text-arc-success' : 'text-arc-danger'
                      }`}
                    >
                      {tx.amount_cents >= 0 ? '+' : ''}${(tx.amount_cents / 100).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="px-5 py-12 text-center">
                <p className="text-sm text-arc-text-3">No transactions yet.</p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
