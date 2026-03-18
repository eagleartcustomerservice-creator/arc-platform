'use client';

import { useEffect, useState, use } from 'react';
import Link from 'next/link';
import { request } from '@arc/shared/lib/api-client';
import { ShareFundingBar } from '../../../components/ShareFundingBar';
import { OrderEntryPanel } from '../../../components/OrderEntryPanel';
import { OrderBookDisplay } from '../../../components/OrderBookDisplay';
import { PriceChart } from '../../../components/PriceChart';
import { SectionHeader } from '../../../components/SectionHeader';

interface ListingDetail {
  listing_id: string;
  title: string;
  artist_name?: string;
  era_id?: string;
  share_price_usd: number;
  sold_shares: number;
  total_shares: number;
  funding_raised_usd: number;
  funding_goal_usd: number;
  shareholder_count: number;
  status: string;
  description?: string;
  created_at: string;
}

export default function ArtworkDetailPage({ params }: { params: Promise<{ listing_id: string }> }) {
  const { listing_id } = use(params);
  const [listing, setListing] = useState<ListingDetail | null>(null);
  const [orderBook, setOrderBook] = useState<{ bids: any[]; asks: any[] }>({ bids: [], asks: [] });
  const [priceHistory, setPriceHistory] = useState<any[]>([]);
  const [tab, setTab] = useState<'trades' | 'orders' | 'governance' | 'dividends'>('trades');
  const [tabData, setTabData] = useState<any[]>([]);
  const [purchaseQty, setPurchaseQty] = useState('');
  const [purchasing, setPurchasing] = useState(false);
  const [purchaseMsg, setPurchaseMsg] = useState<string | null>(null);

  useEffect(() => {
    request<any>(`/ops/fractional-listings/${listing_id}`, { unwrapData: false })
      .then((r) => setListing(r?.data ?? r))
      .catch(() => {});
    request<any>(`/ops/marketplace/orderbook/${listing_id}`, { unwrapData: false })
      .then((r) => setOrderBook({ bids: r?.data?.bids ?? r?.bids ?? [], asks: r?.data?.asks ?? r?.asks ?? [] }))
      .catch(() => {});
    request<any>(`/ops/marketplace/price-history/${listing_id}`, { unwrapData: false })
      .then((r) => setPriceHistory(r?.data ?? r?.history ?? []))
      .catch(() => {});
  }, [listing_id]);

  useEffect(() => {
    const endpoints: Record<string, string> = {
      trades: `/ops/marketplace/trades?listing_id=${listing_id}`,
      orders: `/ops/marketplace/orders?listing_id=${listing_id}`,
      governance: `/ops/fractional-governance/proposals?listing_id=${listing_id}`,
      dividends: `/ops/fractional-dividends?listing_id=${listing_id}`,
    };
    request<any>(endpoints[tab], { unwrapData: false })
      .then((r) => setTabData(r?.data ?? []))
      .catch(() => setTabData([]));
  }, [tab, listing_id]);

  const handlePlaceOrder = async (order: any) => {
    await request<any>('/ops/marketplace/orders', {
      method: 'POST',
      body: order,
      unwrapData: false,
    });
  };

  const handlePurchase = async () => {
    const qty = parseInt(purchaseQty);
    if (!qty || qty <= 0) return;
    setPurchasing(true);
    setPurchaseMsg(null);
    try {
      await request<any>('/ops/fractional-shares/purchase', {
        method: 'POST',
        body: { listing_id, quantity: qty },
        unwrapData: false,
      });
      setPurchaseMsg(`Successfully purchased ${qty} shares`);
      setPurchaseQty('');
    } catch (err) {
      setPurchaseMsg(err instanceof Error ? err.message : 'Purchase failed');
    } finally {
      setPurchasing(false);
    }
  };

  if (!listing) {
    return <div className="flex items-center justify-center min-h-[40vh] text-arc-text-3 text-sm">Loading...</div>;
  }

  const isFunding = listing.status === 'active';
  const marketCap = listing.share_price_usd * listing.total_shares;
  const fmtCap = marketCap >= 1_000_000
    ? `$${(marketCap / 1_000_000).toFixed(2)}M`
    : marketCap >= 1_000
      ? `$${(marketCap / 1_000).toFixed(1)}K`
      : `$${marketCap.toFixed(0)}`;
  const available = listing.total_shares - listing.sold_shares;
  const ownershipPerShare = listing.total_shares > 0 ? (100 / listing.total_shares).toFixed(4) : '0';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Left: 60% */}
        <div className="lg:col-span-3 space-y-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Link href="/discover" className="text-xs text-arc-text-3 hover:text-arc-text-2 transition-colors">Discover</Link>
              <span className="text-xs text-arc-text-3">/</span>
            </div>
            <h1 className="text-xl font-bold text-arc-text-1">{listing.title}</h1>
            {listing.artist_name && <p className="text-sm text-arc-text-3 mt-0.5">{listing.artist_name}</p>}
            {listing.era_id && <p className="text-xs text-arc-text-3">{listing.era_id}</p>}
          </div>

          <div className="aspect-[16/9] bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] flex items-center justify-center">
            <span className="text-arc-text-3 text-sm uppercase tracking-wider">Artwork Preview</span>
          </div>

          {/* Trading stats row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] px-3 py-2">
              <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Market Cap</p>
              <p className="text-sm font-semibold text-arc-text-1 tabular-nums">{fmtCap}</p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] px-3 py-2">
              <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Share Price</p>
              <p className="text-sm font-semibold text-[var(--exchange-accent)] tabular-nums">${listing.share_price_usd?.toFixed(2)}</p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] px-3 py-2">
              <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Shareholders</p>
              <p className="text-sm font-semibold text-arc-text-1 tabular-nums">{listing.shareholder_count}</p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] px-3 py-2">
              <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Available</p>
              <p className="text-sm font-semibold text-arc-text-1 tabular-nums">{available.toLocaleString()}</p>
            </div>
          </div>

          {isFunding && (
            <ShareFundingBar
              soldShares={listing.sold_shares}
              totalShares={listing.total_shares}
              fundingRaisedUsd={listing.funding_raised_usd}
              fundingGoalUsd={listing.funding_goal_usd}
            />
          )}

          <PriceChart data={priceHistory} />

          {/* Share Structure */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Share Structure</h3>
            <div className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm mb-3">
              <div>
                <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Total Shares</p>
                <p className="text-sm font-medium text-arc-text-1 tabular-nums">{listing.total_shares?.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Sold</p>
                <p className="text-sm font-medium text-arc-text-1 tabular-nums">{listing.sold_shares?.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Status</p>
                <p className="text-sm font-medium text-arc-text-1 capitalize">{listing.status?.replace(/_/g, ' ')}</p>
              </div>
              <div>
                <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Per-Share Ownership</p>
                <p className="text-sm font-medium text-arc-text-1 tabular-nums">{ownershipPerShare}%</p>
              </div>
            </div>
            <p className="text-xs text-arc-text-2 leading-relaxed">
              This artwork has been divided into {listing.total_shares?.toLocaleString()} fractional shares.
              Each share represents a {ownershipPerShare}% ownership stake in the underlying physical artwork.
              Shareholders receive pro-rata voting rights and dividend distributions.
            </p>
          </div>
        </div>

        {/* Right: 40% */}
        <div className="lg:col-span-2 space-y-4">
          {isFunding ? (
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Purchase Shares</h3>
              <p className="text-xs text-arc-text-2 mb-3">
                This artwork is in its initial funding round. Purchase shares directly at the offering price of ${listing.share_price_usd?.toFixed(2)} per share.
              </p>
              <div className="mb-3">
                <label className="block text-[11px] font-medium text-arc-text-3 mb-1">Quantity</label>
                <input
                  type="number"
                  min="1"
                  value={purchaseQty}
                  onChange={(e) => setPurchaseQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-[var(--exchange-accent)] focus:outline-none tabular-nums"
                  placeholder="Number of shares"
                />
              </div>
              {parseInt(purchaseQty) > 0 && (
                <p className="text-xs text-arc-text-2 mb-3 tabular-nums">
                  Total: <strong className="text-arc-text-1">${(parseInt(purchaseQty) * listing.share_price_usd).toFixed(2)}</strong>
                  <span className="text-arc-text-3 ml-1">(no IPO fee)</span>
                </p>
              )}
              {purchaseMsg && (
                <p className={`text-xs mb-3 ${purchaseMsg.includes('Success') ? 'text-[var(--exchange-accent)]' : 'text-red-400'}`}>{purchaseMsg}</p>
              )}
              <button
                onClick={handlePurchase}
                disabled={purchasing || !purchaseQty || parseInt(purchaseQty) <= 0}
                className="w-full py-2.5 text-sm font-semibold rounded-[var(--arc-radius-button)] bg-[var(--exchange-accent)] text-white hover:bg-[var(--exchange-accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {purchasing ? 'Purchasing...' : 'Purchase Shares'}
              </button>
            </div>
          ) : (
            <OrderEntryPanel
              listingId={listing_id}
              bestBid={orderBook.bids[0]?.price}
              bestAsk={orderBook.asks[0]?.price}
              onSubmit={handlePlaceOrder}
            />
          )}

          <OrderBookDisplay bids={orderBook.bids} asks={orderBook.asks} />
        </div>
      </div>

      {/* ── Activity Tabs ── */}
      <section>
        <div className="flex gap-1 border-b border-arc-border-1 mb-1">
          {(['trades', 'orders', 'governance', 'dividends'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-2 text-xs font-semibold capitalize border-b-2 transition-colors ${
                tab === t
                  ? 'border-[var(--exchange-accent)] text-[var(--exchange-accent)]'
                  : 'border-transparent text-arc-text-3 hover:text-arc-text-1'
              }`}
            >
              {t.charAt(0).toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
        <p className="text-xs text-arc-text-3 mb-4">
          {tab === 'trades' && 'Recent trades executed for this artwork.'}
          {tab === 'orders' && 'Your open and filled orders for this artwork.'}
          {tab === 'governance' && 'Governance proposals related to this artwork.'}
          {tab === 'dividends' && 'Dividend distributions from this artwork.'}
        </p>
        {tabData.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-sm text-arc-text-2">No {tab} data yet.</p>
            <p className="text-xs text-arc-text-3 mt-1">Activity will appear here as it occurs.</p>
          </div>
        ) : (
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
            <pre className="text-xs text-arc-text-2 overflow-x-auto">{JSON.stringify(tabData, null, 2)}</pre>
          </div>
        )}
      </section>
    </div>
  );
}
