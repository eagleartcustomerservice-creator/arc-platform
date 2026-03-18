'use client';

import { useState } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

const TIER_TABS = ['All', 'Original', 'Limited', 'Open', 'Digital'] as const;

function TierBadge({ tier }: { tier: string }) {
  const map: Record<string, string> = {
    original: 'text-arc-gold-1 bg-arc-gold-dim border-arc-gold-border',
    limited: 'text-arc-info bg-arc-info/10 border-arc-info/20',
    open: 'text-arc-success bg-arc-success/10 border-arc-success/20',
    digital: 'text-arc-gold-2 bg-arc-gold-3/10 border-arc-gold-border/20',
  };
  return (
    <span className={`inline-flex items-center text-[0.6875rem] font-medium px-2 py-0.5 rounded-[var(--arc-radius-pill)] border ${map[tier?.toLowerCase()] ?? 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1'}`}>
      {tier || 'Unknown'}
    </span>
  );
}

function MintStatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    minted: 'text-arc-success bg-arc-success-dim border-arc-success/25',
    pending: 'text-arc-warning bg-arc-warning-dim border-arc-warning/25',
    draft: 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1',
    burned: 'text-arc-danger bg-arc-danger-dim border-arc-danger/25',
  };
  return (
    <span className={`inline-flex items-center text-[0.6875rem] font-medium px-2 py-0.5 rounded-[var(--arc-radius-pill)] border ${map[status?.toLowerCase()] ?? map.draft}`}>
      {status || 'Draft'}
    </span>
  );
}

export default function TokensPage() {
  const [tier, setTier] = useState('All');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');

  const { data, isLoading, error } = useApi(
    () => api.tokens.list(),
    [],
  );

  const tokens = data ?? [];
  const tierFiltered = tier === 'All'
    ? tokens
    : tokens.filter((t) => (t.tier || '').toLowerCase() === tier.toLowerCase());
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = normalizedQuery
    ? tierFiltered.filter((token) =>
      [
        token.master_title,
        token.title,
        token.token_id,
        token.owner_name,
        token.tier,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(normalizedQuery)
    )
    : tierFiltered;

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-arc-text-1 font-display">Tokens</h1>
          <p className="mt-1 text-sm text-arc-text-3">All edition tokens across the ARC platform</p>
        </div>
        <span className="text-sm text-arc-text-3 font-mono tabular-nums">{tokens.length} tokens</span>
      </header>

      {/* KPI row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: 'Total Tokens', value: tokens.length, color: 'text-arc-text-1' },
          { label: 'Minted', value: tokens.filter((t) => t.nft_status === 'minted').length, color: 'text-arc-success' },
          { label: 'Pending', value: tokens.filter((t) => t.nft_status === 'minting').length, color: 'text-arc-warning' },
          { label: 'On-chain', value: tokens.filter((t) => t.nft_token_id != null).length, color: 'text-arc-gold-1' },
        ].map((stat) => (
          <div key={stat.label} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">{stat.label}</p>
            <p className={`text-xl font-display font-bold tabular-nums ${stat.color}`}>{stat.value}</p>
          </div>
        ))}
      </div>

      {/* Search + Tier Tabs */}
      <div className="flex flex-col sm:flex-row gap-4">
        <form className="flex-1 flex" onSubmit={(e) => { e.preventDefault(); setQuery(searchInput); }}>
          <input
            type="text"
            placeholder="Search tokens..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="flex-1 px-4 py-2.5 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-l-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
          />
          <button type="submit" className="px-4 py-2.5 bg-arc-bg-3 border border-l-0 border-arc-border-1 rounded-r-[var(--arc-radius-button)] text-arc-text-2 hover:text-arc-text-1 transition-colors">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </button>
        </form>

        <div className="flex gap-1">
          {TIER_TABS.map((t) => (
            <button
              key={t}
              onClick={() => setTier(t)}
              className={`px-3 py-2 text-xs font-medium rounded-[var(--arc-radius-button)] transition-all duration-[var(--arc-transition-fast)] whitespace-nowrap ${
                tier === t
                  ? 'bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border'
                  : 'text-arc-text-2 hover:bg-arc-bg-3 border border-transparent'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Loading */}
      {isLoading && (
        <div className="flex items-center justify-center h-48">
          <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
            <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {error && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">{error}</div>
      )}

      {/* Token Table */}
      {!isLoading && !error && (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
          <div className="hidden sm:grid grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] gap-4 px-5 py-3 border-b border-arc-border-1 bg-arc-bg-1">
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Token</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Tier</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Edition</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Mint Status</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Owner</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Chain</span>
          </div>

          {filtered.length > 0 ? (
            <div className="divide-y divide-arc-border-1">
              {filtered.map((token) => (
                <div key={token.token_id} className="grid grid-cols-1 sm:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] gap-2 sm:gap-4 px-5 py-3 hover:bg-arc-bg-3/40 transition-colors">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-arc-text-1 truncate">{token.master_title || token.title || 'Untitled'}</p>
                    <p className="text-xs text-arc-text-3 font-mono truncate">{token.token_id}</p>
                  </div>
                  <div><TierBadge tier={token.tier} /></div>
                  <span className="text-sm text-arc-text-2 font-mono tabular-nums">
                    {token.edition_number ? `#${token.edition_number}${token.edition_total ? `/${token.edition_total}` : ''}` : '—'}
                  </span>
                  <div><MintStatusBadge status={token.nft_status} /></div>
                  <span className="text-sm text-arc-text-2 truncate">{token.owner_name || '—'}</span>
                  <span className="text-xs text-arc-text-3">
                    {token.blockchain_tx_hash ? (
                      <span className="flex items-center gap-1 text-arc-success">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                        On-chain
                      </span>
                    ) : 'Off-chain'}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-5 py-16 text-center">
              <p className="text-sm text-arc-text-3">No tokens found.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
