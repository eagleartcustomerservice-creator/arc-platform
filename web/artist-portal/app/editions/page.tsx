'use client';

import Link from 'next/link';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

const TIER_STYLES: Record<string, string> = {
  original: 'bg-arc-gold-dim text-arc-gold-1 border-arc-gold-border',
  limited: 'bg-arc-bg-3 text-arc-text-1 border-arc-border-2',
  open: 'bg-arc-bg-3 text-arc-text-2 border-arc-border-1',
  digital: 'bg-arc-info-dim text-arc-info border-arc-info/30',
};

const NFT_STYLES: Record<string, string> = {
  minted: 'text-arc-gold-1',
  minting: 'text-arc-warning',
  unminted: 'text-arc-text-3',
  failed: 'text-arc-danger',
};

export default function EditionsPage() {
  const { data: tokens, isLoading, error } = useApi(() => api.tokens.list(), []);
  const items = tokens ?? [];

  return (
    <div className="space-y-[var(--arc-section-gap)]">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight">
            Editions
          </h1>
          <p className="text-sm text-arc-text-3 mt-1">
            {items.length} token{items.length !== 1 ? 's' : ''} across your master assets
          </p>
        </div>
        <Link
          href="/editions/new"
          className="inline-flex items-center gap-2 px-4 py-2 bg-arc-gold-1 text-arc-black text-sm font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 shadow-gold-glow transition-all arc-glint"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          Mint Edition
        </Link>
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

      {/* Table */}
      {!isLoading && items.length > 0 && (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full">
              <thead>
                <tr className="border-b border-arc-border-1">
                  {['Edition', 'Tier', 'Master', 'NFT Status', 'Chain', 'Created'].map((h) => (
                    <th
                      key={h}
                      className="px-5 py-3 text-[11px] font-semibold uppercase tracking-widest text-arc-text-3 text-left"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((token, idx) => (
                  <tr
                    key={token.token_id}
                    className={`border-b border-arc-border-1/40 last:border-b-0 transition-colors hover:bg-arc-bg-3/40 ${
                      idx % 2 === 1 ? 'bg-arc-bg-1/30' : ''
                    }`}
                  >
                    <td className="px-5 py-3 text-sm font-mono text-arc-text-1">
                      #{token.edition_number}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-[var(--arc-radius-pill)] text-[0.625rem] font-medium border ${
                          TIER_STYLES[token.tier] || TIER_STYLES.open
                        }`}
                      >
                        {token.tier}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-xs text-arc-text-2 font-mono">
                      {token.master_id?.slice(0, 8)}
                    </td>
                    <td className="px-5 py-3">
                      <span className={`text-sm font-medium ${NFT_STYLES[token.nft_status] || 'text-arc-text-3'}`}>
                        {token.nft_status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-xs text-arc-text-3">
                      {token.chain || '—'}
                    </td>
                    <td className="px-5 py-3 text-xs text-arc-text-3">
                      {token.created_at ? new Date(token.created_at).toLocaleDateString() : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Empty */}
      {!isLoading && items.length === 0 && !error && (
        <div className="text-center py-16 bg-arc-bg-2 rounded-[var(--arc-radius-panel)] border border-arc-border-1">
          <p className="text-sm text-arc-text-3">No editions created yet.</p>
          <p className="text-xs text-arc-text-3 mt-1">Editions are created from certified master assets.</p>
        </div>
      )}
    </div>
  );
}
