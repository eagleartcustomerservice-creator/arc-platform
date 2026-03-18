'use client';

import { useMyOffers } from '../../hooks/useNegotiation';
import { OFFER_TYPE_LABELS, OFFER_STATUS_COLORS } from '../../lib/negotiationTypes';
import type { NegotiationOffer } from '../../lib/negotiationTypes';

export default function NegotiationsPage() {
  const { offers, stats, isLoading, error, respondToOffer, withdrawOffer } = useMyOffers();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-arc-text-1">Negotiation Engine</h1>
        <p className="text-sm text-arc-text-3 mt-1">Track offers, counter-offers, and deal negotiations in real time.</p>
      </div>

      {error && <div className="px-4 py-3 text-sm text-arc-danger bg-arc-danger-dim rounded-[var(--arc-radius-card)]">{error}</div>}

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: 'Total Offers', value: stats.total_offers },
            { label: 'Pending', value: stats.pending_offers },
            { label: 'Accepted', value: stats.accepted_offers },
            { label: 'Avg Amount', value: stats.avg_offer_amount ? `$${Math.round(stats.avg_offer_amount).toLocaleString()}` : '--' },
          ].map((item) => (
            <div key={item.label} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 text-center">
              <p className="text-lg font-bold text-arc-text-1">{item.value}</p>
              <p className="text-[0.625rem] text-arc-text-3 uppercase tracking-wide mt-0.5">{item.label}</p>
            </div>
          ))}
        </div>
      )}

      {/* Offers list */}
      <div>
        <h2 className="text-sm font-semibold text-arc-text-1 mb-3">My Offers</h2>
        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 animate-pulse">
                <div className="h-4 w-1/3 bg-arc-bg-3 rounded" />
              </div>
            ))}
          </div>
        ) : offers.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm text-arc-text-3">No offers yet. Negotiate deals from asset and licensing pages.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {offers.map((offer: NegotiationOffer) => (
              <div key={offer.offer_id} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={`inline-flex items-center px-2 py-0.5 text-[0.625rem] font-semibold rounded-full ${OFFER_STATUS_COLORS[offer.status]}`}>
                      {offer.status}
                    </span>
                    <span className="text-xs text-arc-text-3">{OFFER_TYPE_LABELS[offer.offer_type]}</span>
                  </div>
                  {offer.amount_usd != null && (
                    <span className="text-sm font-semibold text-arc-gold-1">${offer.amount_usd.toLocaleString()}</span>
                  )}
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <div className="min-w-0">
                    <p className="text-sm text-arc-text-1 truncate">{offer.deal_title ?? `Deal ${offer.deal_id.slice(0, 8)}`}</p>
                    <p className="text-[0.625rem] text-arc-text-3 mt-0.5">
                      {offer.proposer_name ?? 'Unknown'} &middot; {new Date(offer.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  {offer.status === 'pending' && (
                    <div className="flex gap-1.5 shrink-0 ml-3">
                      <button
                        onClick={() => respondToOffer(offer.offer_id, 'accept')}
                        className="px-2.5 py-1 text-[0.625rem] font-medium rounded-[var(--arc-radius-small)] bg-arc-success-dim text-arc-success hover:bg-arc-success/20 transition-colors"
                      >
                        Accept
                      </button>
                      <button
                        onClick={() => respondToOffer(offer.offer_id, 'reject')}
                        className="px-2.5 py-1 text-[0.625rem] font-medium rounded-[var(--arc-radius-small)] bg-arc-danger-dim text-arc-danger hover:bg-arc-danger/20 transition-colors"
                      >
                        Reject
                      </button>
                      <button
                        onClick={() => withdrawOffer(offer.offer_id)}
                        className="px-2.5 py-1 text-[0.625rem] font-medium rounded-[var(--arc-radius-small)] bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1 transition-colors"
                      >
                        Withdraw
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
