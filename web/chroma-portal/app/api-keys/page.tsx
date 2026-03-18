'use client';

import { useState, useMemo } from 'react';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { AuthProvider } from '@arc/shared/auth/AuthProvider';
import useAuth from '@arc/shared/hooks/useAuth';

/* ── Fallback data (shown when API is unavailable) ── */
const FALLBACK_KEYS = [
  { key_id: 'k-001', label: 'Production API Key', prefix: 'arc_live_...x9K2', status: 'active', scopes: ['auth', 'identity', 'artwork', 'marketplace'], created_at: '2024-01-21T00:00:00Z', last_used_at: '2025-02-09T14:30:00Z' },
  { key_id: 'k-002', label: 'Staging Environment', prefix: 'arc_test_...mP4j', status: 'active', scopes: ['auth', 'identity', 'artwork'], created_at: '2024-06-15T00:00:00Z', last_used_at: '2025-02-08T09:12:00Z' },
  { key_id: 'k-003', label: 'Webhook Relay', prefix: 'arc_live_...bR7n', status: 'active', scopes: ['webhooks'], created_at: '2024-09-03T00:00:00Z', last_used_at: '2025-02-07T22:45:00Z' },
  { key_id: 'k-004', label: 'Deprecated v1 Key', prefix: 'arc_live_...c3Ij', status: 'revoked', scopes: ['auth'], created_at: '2023-11-10T00:00:00Z', last_used_at: '2024-12-01T08:00:00Z' },
];

const SCOPE_COLORS: Record<string, string> = {
  auth: 'text-arc-success bg-arc-success/10 border-arc-success/20',
  identity: 'text-arc-info bg-arc-info/10 border-arc-info/20',
  artwork: 'text-arc-gold-1 bg-arc-gold-dim border-arc-gold-border',
  marketplace: 'text-arc-gold-2 bg-arc-gold-3/10 border-arc-gold-border/20',
  webhooks: 'text-arc-warning bg-arc-warning/10 border-arc-warning/20',
};

function KeyStatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    active: 'text-arc-success bg-arc-success-dim border-arc-success/25',
    revoked: 'text-arc-danger bg-arc-danger/10 border-arc-danger/25',
    expired: 'text-arc-warning bg-arc-warning-dim border-arc-warning/25',
  };
  return (
    <span className={`inline-flex items-center text-[0.625rem] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-[var(--arc-radius-pill)] border ${map[status?.toLowerCase()] ?? map.revoked}`}>
      {status || 'Unknown'}
    </span>
  );
}

function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function relativeTime(dateStr: string | null | undefined): string {
  if (!dateStr) return 'Never';
  const diff = Date.now() - new Date(dateStr).getTime();
  const hours = Math.floor(diff / 3_600_000);
  if (hours < 1) return 'Just now';
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(dateStr);
}

function ApiKeysContent() {
  const { actor } = useAuth();
  const developerId = actor?.actor_person_id || 'default';
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'revoked'>('all');

  const { data: apiKeys, isLoading, error, refetch } = useApi(
    () => api.developers.keys(developerId),
    [developerId],
  );

  // Use API data with fallback
  const keys = useMemo(() => {
    if (apiKeys && apiKeys.length > 0) return apiKeys;
    if (error) return FALLBACK_KEYS;
    return isLoading ? [] : FALLBACK_KEYS;
  }, [apiKeys, isLoading, error]);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return keys;
    return keys.filter((k) => k.status === statusFilter);
  }, [keys, statusFilter]);

  const detail = selectedKey ? keys.find((k) => k.key_id === selectedKey) : null;

  const kpis = useMemo(() => [
    { label: 'Total Keys', value: keys.length },
    { label: 'Active', value: keys.filter((k) => k.status === 'active').length },
    { label: 'Revoked', value: keys.filter((k) => k.status === 'revoked').length },
  ], [keys]);

  return (
    <div className="space-y-6">
      {/* ── Header ──────────────────────────────────── */}
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-arc-text-1 font-display">API Keys</h1>
          <p className="mt-1 text-sm text-arc-text-3">Manage developer API keys and access scopes</p>
        </div>
        <button
          onClick={refetch}
          className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-arc-text-2 border border-arc-border-2 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border hover:text-arc-gold-1 transition-colors duration-[var(--arc-transition-fast)]"
        >
          Refresh
        </button>
      </header>

      {/* ── KPI Row ─────────────────────────────────── */}
      <div className="grid grid-cols-3 gap-4">
        {kpis.map((stat) => (
          <div key={stat.label} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">{stat.label}</p>
            <p className="text-xl font-display font-bold tabular-nums text-arc-text-1">
              {isLoading ? '—' : stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* ── Status Tabs ─────────────────────────────── */}
      <div className="flex gap-1">
        {(['all', 'active', 'revoked'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => { setStatusFilter(tab); setSelectedKey(null); }}
            className={`px-3 py-2 text-xs font-medium rounded-[var(--arc-radius-button)] capitalize transition-all duration-[var(--arc-transition-fast)] ${
              statusFilter === tab
                ? 'bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border'
                : 'text-arc-text-2 hover:bg-arc-bg-3 border border-transparent'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* ── Key List + Detail Split ─────────────────── */}
      <div className="flex gap-6 min-h-[400px]">
        {/* Left: Key list */}
        <div className="w-full lg:w-1/2 space-y-2">
          {isLoading && [1, 2, 3].map((n) => (
            <div key={n} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4 animate-pulse">
              <div className="h-4 bg-arc-bg-3 rounded w-2/3 mb-2" />
              <div className="h-3 bg-arc-bg-3 rounded w-1/3" />
            </div>
          ))}

          {!isLoading && filtered.map((key) => (
            <button
              key={key.key_id}
              onClick={() => setSelectedKey(key.key_id)}
              className={`w-full text-left bg-arc-bg-2 border rounded-[var(--arc-radius-card)] p-4 transition-all duration-[var(--arc-transition-fast)] ${
                selectedKey === key.key_id
                  ? 'border-arc-gold-border shadow-card'
                  : 'border-arc-border-1 hover:border-arc-border-2'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-arc-text-1">{key.label || 'API Key'}</h3>
                <KeyStatusBadge status={key.status} />
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs text-arc-text-3">{key.prefix || key.key_id}</span>
                <span className="text-[0.6875rem] text-arc-text-3">• Created {formatDate(key.created_at)}</span>
              </div>
              <div className="flex items-center gap-1.5 mt-2">
                {(key.scopes || []).slice(0, 4).map((scope: string) => (
                  <span key={scope} className={`px-1.5 py-0.5 text-[0.6rem] font-medium rounded border ${SCOPE_COLORS[scope] || 'text-arc-text-3 bg-arc-bg-3 border-arc-border-1'}`}>
                    {scope}
                  </span>
                ))}
                {(key.scopes || []).length > 4 && (
                  <span className="text-[0.6rem] text-arc-text-3">+{key.scopes.length - 4}</span>
                )}
              </div>
            </button>
          ))}

          {!isLoading && filtered.length === 0 && (
            <div className="text-center py-12">
              <p className="text-sm text-arc-text-3">No keys match this filter.</p>
            </div>
          )}
        </div>

        {/* Right: Key detail */}
        <div className="hidden lg:block w-1/2">
          {detail ? (
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6 space-y-6 sticky top-6">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-arc-text-1 font-display">{detail.label || 'API Key'}</h2>
                <KeyStatusBadge status={detail.status} />
              </div>

              {/* Masked key */}
              <div>
                <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-2">Key</p>
                <div className="flex items-center gap-2">
                  <div className="flex-1 bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-4 py-2.5">
                    <span className="font-mono text-sm text-arc-text-2">{detail.prefix || detail.key_id}</span>
                  </div>
                  <button className="shrink-0 border border-arc-border-2 rounded-[var(--arc-radius-button)] px-3 py-2.5 text-[0.6875rem] font-semibold uppercase tracking-wider text-arc-text-2 hover:border-arc-gold-border hover:text-arc-gold-1 transition-colors">
                    Copy
                  </button>
                </div>
              </div>

              {/* Scopes */}
              <div>
                <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-2">Scopes</p>
                <div className="border border-arc-border-1 rounded-[var(--arc-radius-card)] overflow-hidden">
                  {(detail.scopes || []).map((scope: string, i: number) => (
                    <div
                      key={scope}
                      className={`flex items-center gap-3 px-4 py-3 ${
                        i < detail.scopes.length - 1 ? 'border-b border-arc-border-1' : ''
                      }`}
                    >
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-arc-gold-dim border border-arc-gold-border">
                        <svg className="h-3 w-3 text-arc-gold-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                      </span>
                      <span className="text-sm font-medium text-arc-text-1 capitalize">{scope}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Metadata */}
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-3">
                  <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-arc-text-3 mb-1">Created</p>
                  <p className="text-sm font-medium text-arc-text-2">{formatDate(detail.created_at)}</p>
                </div>
                <div className="bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-3">
                  <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-arc-text-3 mb-1">Last Used</p>
                  <p className="text-sm font-medium text-arc-text-2">{relativeTime(detail.last_used_at)}</p>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-3 pt-2 border-t border-arc-border-1">
                {detail.status === 'active' && (
                  <button className="border border-arc-border-2 rounded-[var(--arc-radius-button)] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-arc-text-2 hover:border-arc-gold-border hover:text-arc-gold-1 transition-colors">
                    Regenerate
                  </button>
                )}
                <button className="border border-arc-border-2 rounded-[var(--arc-radius-button)] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-arc-text-3 hover:border-arc-danger hover:text-arc-danger transition-colors ml-auto">
                  {detail.status === 'active' ? 'Revoke' : 'Delete'}
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-8 text-center h-full flex flex-col items-center justify-center">
              <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-arc-bg-1 border border-arc-border-1 flex items-center justify-center">
                <svg className="w-7 h-7 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15.75 5.25a3 3 0 013 3m3 0a6 6 0 01-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1121.75 8.25z" />
                </svg>
              </div>
              <h3 className="text-sm font-semibold text-arc-text-1 mb-1">Select a key</h3>
              <p className="text-xs text-arc-text-3">Click an API key to view its details and scopes</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ApiKeysPage() {
  return (
    <AuthProvider apiBaseUrl={process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000'}>
      <ApiKeysContent />
    </AuthProvider>
  );
}
