'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import api from '@arc/shared/lib/api-client';
import type {
  EfosTransportProfile,
  EfosTransportStatus,
  EfosPreflightResult,
  EfosPreflightGate,
} from '@arc/shared/lib/types';

// ── Status badge ──────────────────────────────────────────────────

const PROFILE_STATUS_COLORS: Record<string, { dot: string; bg: string; text: string }> = {
  draft:      { dot: 'bg-zinc-400',   bg: 'bg-zinc-500/10',   text: 'text-zinc-400' },
  active:     { dot: 'bg-green-400',  bg: 'bg-green-500/10',  text: 'text-green-400' },
  deprecated: { dot: 'bg-amber-400',  bg: 'bg-amber-500/10',  text: 'text-amber-400' },
  revoked:    { dot: 'bg-red-400',    bg: 'bg-red-500/10',    text: 'text-red-400' },
};

function ProfileStatusBadge({ status }: { status: string }) {
  const c = PROFILE_STATUS_COLORS[status] ?? PROFILE_STATUS_COLORS.draft;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium ${c.bg} ${c.text}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${c.dot}`} />
      {status}
    </span>
  );
}

function shortHash(hash: string | null): string {
  if (!hash) return '—';
  return hash.length > 16 ? `${hash.slice(0, 8)}...${hash.slice(-8)}` : hash;
}

// ── Filter tabs ───────────────────────────────────────────────────

type FilterTab = 'all' | 'draft' | 'active' | 'deprecated';

const FILTER_TABS: { key: FilterTab; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'draft', label: 'Draft' },
  { key: 'active', label: 'Active' },
  { key: 'deprecated', label: 'Deprecated' },
];

// ── Main Component ────────────────────────────────────────────────

export default function TransportProfilesPage() {
  const [profiles, setProfiles] = useState<EfosTransportProfile[]>([]);
  const [filter, setFilter] = useState<FilterTab>('all');
  const [loading, setLoading] = useState(true);
  const [preflightResults, setPreflightResults] = useState<Record<string, EfosPreflightResult>>({});
  const [preflightLoading, setPreflightLoading] = useState<Set<string>>(new Set());

  const fetchProfiles = useCallback(async () => {
    try {
      const res = await api.efosRip.listTransportProfiles();
      setProfiles(res.profiles ?? []);
    } catch {
      // silently fail
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProfiles();
  }, [fetchProfiles]);

  // ── Actions ─────────────────────────────────────────────────────

  const handleActivate = async (id: string) => {
    await api.efosRip.activateProfile(id);
    fetchProfiles();
  };

  const handleDeprecate = async (id: string) => {
    await api.efosRip.deprecateProfile(id);
    fetchProfiles();
  };

  const handlePreflight = async (id: string) => {
    setPreflightLoading((prev) => new Set(prev).add(id));
    try {
      const result = await api.efosRip.preflightProfile(id);
      setPreflightResults((prev) => ({ ...prev, [id]: result }));
    } catch {
      // handle error
    } finally {
      setPreflightLoading((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  // ── Filtered profiles ───────────────────────────────────────────

  const filtered = profiles.filter((p) => {
    if (filter === 'all') return true;
    return p.status === filter;
  });

  // ── Render ──────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      {/* ── Header ─────────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <div>
          <Link href="/rip" className="text-xs text-arc-text-3 hover:text-[var(--arc-gold-1)] transition-colors">
            &larr; Back to RIP Console
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight text-arc-text-1 mt-1">
            Transport Profiles
          </h1>
          <p className="text-sm text-arc-text-3 mt-1">
            Printer + substrate + DPI configurations for CUPS transport
          </p>
        </div>
      </div>

      {/* ── Filter Tabs ────────────────────────────────────────── */}
      <div className="flex items-center gap-1 border-b border-[var(--arc-border-1)] pb-px">
        {FILTER_TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setFilter(tab.key)}
            className={`px-3 py-2 text-xs font-medium rounded-t-lg transition-colors ${
              filter === tab.key
                ? 'text-[var(--arc-gold-1)] border-b-2 border-[var(--arc-gold-1)]'
                : 'text-arc-text-3 hover:text-arc-text-2'
            }`}
          >
            {tab.label}
            {filter === tab.key && (
              <span className="ml-1.5 text-[10px] tabular-nums">({filtered.length})</span>
            )}
          </button>
        ))}
      </div>

      {/* ── Profiles Grid ──────────────────────────────────────── */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="rounded-xl border border-[var(--arc-border-1)] bg-[var(--arc-bg-2)] p-5 h-48" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-[var(--arc-border-1)] bg-[var(--arc-bg-2)] p-8 text-center">
          <p className="text-sm text-arc-text-3">No transport profiles found</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((profile) => (
            <div
              key={profile.transport_profile_id}
              className={`rounded-xl border bg-[var(--arc-bg-2)] p-5 transition-all ${
                profile.status === 'active'
                  ? 'border-green-500/20'
                  : 'border-[var(--arc-border-1)]'
              }`}
            >
              {/* Card header */}
              <div className="flex items-start justify-between mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-arc-text-1">
                    {profile.printer_model}
                  </h3>
                  <p className="font-mono text-[10px] text-arc-text-3 mt-0.5">
                    {shortHash(profile.transport_profile_id)}
                  </p>
                </div>
                <ProfileStatusBadge status={profile.status} />
              </div>

              {/* Profile details */}
              <div className="space-y-2 mb-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-arc-text-3">DPI</span>
                  <span className="text-arc-text-2 tabular-nums">{profile.dpi_x} &times; {profile.dpi_y}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-arc-text-3">Driver</span>
                  <span className="text-arc-text-2">{profile.driver}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-arc-text-3">Connection</span>
                  <span className="text-arc-text-2 uppercase">{profile.connection}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-arc-text-3">Media Key</span>
                  <span className="text-arc-text-2 font-mono text-[10px]">{profile.media_key}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-arc-text-3">Media ICC</span>
                  <span className="text-arc-text-2 font-mono text-[10px]">
                    {profile.media_icc_profile_id ? shortHash(profile.media_icc_profile_id) : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-arc-text-3">Format</span>
                  <span className="text-arc-text-2">{profile.raster_format}</span>
                </div>
              </div>

              {/* Description */}
              {profile.description && (
                <p className="text-xs text-arc-text-3 mb-3 line-clamp-2">{profile.description}</p>
              )}

              {/* LP Options */}
              {profile.lp_options_json && (
                <div className="mb-3 rounded-lg bg-arc-bg-3/50 px-3 py-2">
                  <p className="text-[10px] text-arc-text-3 uppercase tracking-wider mb-1">LP Options</p>
                  <p className="font-mono text-[10px] text-arc-text-2">
                    {(() => {
                      try {
                        const opts = JSON.parse(profile.lp_options_json);
                        return Object.entries(opts).map(([k, v]) => `${k}: ${v}`).join(', ');
                      } catch { return profile.lp_options_json; }
                    })()}
                  </p>
                </div>
              )}

              {/* Profile hash */}
              <div className="flex items-center justify-between text-[10px] mb-4">
                <span className="text-arc-text-3">Hash</span>
                <span className="font-mono text-arc-text-3">{shortHash(profile.profile_hash)}</span>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2 pt-3 border-t border-[var(--arc-border-1)]">
                {profile.status === 'draft' && (
                  <button
                    onClick={() => handleActivate(profile.transport_profile_id)}
                    className="px-3 py-1.5 rounded-lg text-[11px] font-medium bg-[var(--arc-gold-1)]/10 text-[var(--arc-gold-1)] hover:bg-[var(--arc-gold-1)]/20 transition-colors"
                  >
                    Activate
                  </button>
                )}
                {profile.status === 'active' && (
                  <button
                    onClick={() => handleDeprecate(profile.transport_profile_id)}
                    className="px-3 py-1.5 rounded-lg text-[11px] font-medium bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 transition-colors"
                  >
                    Deprecate
                  </button>
                )}
                <button
                  onClick={() => handlePreflight(profile.transport_profile_id)}
                  disabled={preflightLoading.has(profile.transport_profile_id)}
                  className="px-3 py-1.5 rounded-lg text-[11px] font-medium bg-arc-bg-3 text-arc-text-2 hover:text-arc-text-1 transition-colors disabled:opacity-50"
                >
                  {preflightLoading.has(profile.transport_profile_id) ? 'Checking...' : 'Preflight'}
                </button>
              </div>

              {/* Preflight Results */}
              {preflightResults[profile.transport_profile_id] && (
                <div className="mt-3 pt-3 border-t border-[var(--arc-border-1)]">
                  <div className="flex items-center gap-2 mb-2">
                    <span className={`text-[11px] font-medium ${
                      preflightResults[profile.transport_profile_id].all_passed
                        ? 'text-green-400'
                        : 'text-red-400'
                    }`}>
                      {preflightResults[profile.transport_profile_id].all_passed
                        ? '✓ All gates passed'
                        : '✗ Preflight failed'}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {(preflightResults[profile.transport_profile_id].gates ?? []).map(
                      (gate: EfosPreflightGate, i: number) => (
                        <div key={i} className="flex items-center gap-2 text-[10px]">
                          <span className={gate.pass ? 'text-green-400' : 'text-red-400'}>
                            {gate.pass ? '✓' : '✗'}
                          </span>
                          <span className="text-arc-text-2">{gate.gate}</span>
                          {!gate.pass && gate.message && (
                            <span className="text-arc-text-3 ml-1">— {gate.message}</span>
                          )}
                        </div>
                      ),
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
