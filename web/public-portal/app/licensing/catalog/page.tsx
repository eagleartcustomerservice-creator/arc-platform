'use client';

import { useState, useEffect, useCallback } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface CatalogItem {
  id: string;
  asset_id: string;
  title: string;
  artist_name: string;
  medium: string;
  right_type: string;
  territory: string[];
  base_fee: number;
  currency: string;
  thumbnail_url?: string;
}

const RIGHT_TYPES = [
  { value: '', label: 'All Rights' },
  { value: 'reproduction', label: 'Reproduction' },
  { value: 'display', label: 'Display' },
  { value: 'distribution', label: 'Distribution' },
  { value: 'derivative', label: 'Derivative Works' },
  { value: 'commercial', label: 'Commercial Use' },
  { value: 'educational', label: 'Educational' },
  { value: 'digital', label: 'Digital' },
  { value: 'print', label: 'Print' },
  { value: 'broadcast', label: 'Broadcast' },
  { value: 'merchandise', label: 'Merchandise' },
];

export default function LicensingCatalogPage() {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [rightType, setRightType] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const limit = 24;

  const fetchCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (rightType) params.set('right_type', rightType);
      params.set('page', String(page));
      params.set('limit', String(limit));

      const token = typeof window !== 'undefined' ? localStorage.getItem('arc_token') : null;
      const res = await fetch(`${API_URL}/portal/licensing/catalog?${params}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (data.ok) {
        setItems(data.data || []);
        setTotal(data.total || 0);
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [search, rightType, page]);

  useEffect(() => { fetchCatalog(); }, [fetchCatalog]);

  const totalPages = Math.ceil(total / limit);

  return (
    <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8 lg:py-24">
      <div className="mb-10">
        <p className="text-xs font-semibold uppercase tracking-wider text-arc-gold-1 mb-3">Licensing Hub</p>
        <h1 className="text-3xl font-bold font-display text-arc-text-1 tracking-tight">Rights Catalog</h1>
        <p className="mt-2 text-base text-arc-text-2">
          Browse available rights for licensing. Filter by type, search by artist or title.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 mb-8">
        <div className="flex-1">
          <input
            type="text"
            placeholder="Search by artist, title, or asset ID..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="w-full px-4 py-2.5 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
          />
        </div>
        <select
          value={rightType}
          onChange={(e) => { setRightType(e.target.value); setPage(1); }}
          className="px-4 py-2.5 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none transition-colors"
        >
          {RIGHT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
      </div>

      {/* Results */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-64 rounded-[var(--arc-radius-card)] bg-arc-bg-2 border border-arc-border-1 animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="text-center py-20">
          <div className="w-14 h-14 mx-auto rounded-full bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center mb-4">
            <svg className="w-6 h-6 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
          <p className="text-sm text-arc-text-2 mb-1">No items found</p>
          <p className="text-xs text-arc-text-3">Try adjusting your search or filters</p>
        </div>
      ) : (
        <>
          <p className="text-xs text-arc-text-3 mb-4">{total} rights available</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {items.map((item) => (
              <div key={item.id} className="group rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 overflow-hidden hover:border-arc-gold-border transition-colors">
                <div className="aspect-[4/3] bg-arc-bg-3 relative">
                  {item.thumbnail_url ? (
                    <img src={item.thumbnail_url} alt={item.title} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <svg className="w-10 h-10 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                    </div>
                  )}
                  <div className="absolute top-2 right-2 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded bg-arc-gold-1/90 text-arc-black">
                    {item.right_type}
                  </div>
                </div>
                <div className="p-4">
                  <h3 className="text-sm font-semibold text-arc-text-1 truncate group-hover:text-arc-gold-1 transition-colors">{item.title}</h3>
                  <p className="text-xs text-arc-text-2 mt-0.5 truncate">{item.artist_name}</p>
                  {item.medium && <p className="text-xs text-arc-text-3 mt-0.5">{item.medium}</p>}
                  <div className="flex items-center justify-between mt-3 pt-3 border-t border-arc-border-1">
                    <span className="text-sm font-semibold text-arc-gold-1">
                      {item.base_fee ? `${item.currency || '$'}${item.base_fee.toLocaleString()}` : 'Contact us'}
                    </span>
                    <a
                      href={`/licensing/request?asset=${item.asset_id}`}
                      className="text-xs font-medium text-arc-text-2 hover:text-arc-gold-1 transition-colors"
                    >
                      Request →
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 mt-10">
              <button onClick={() => setPage(Math.max(1, page - 1))} disabled={page === 1} className="px-3 py-1.5 text-xs text-arc-text-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border disabled:opacity-30 disabled:cursor-not-allowed transition-colors">Prev</button>
              <span className="text-xs text-arc-text-3">Page {page} of {totalPages}</span>
              <button onClick={() => setPage(Math.min(totalPages, page + 1))} disabled={page === totalPages} className="px-3 py-1.5 text-xs text-arc-text-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border disabled:opacity-30 disabled:cursor-not-allowed transition-colors">Next</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
