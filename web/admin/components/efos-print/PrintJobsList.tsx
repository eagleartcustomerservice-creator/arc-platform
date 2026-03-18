'use client';

/**
 * EFOS Print Jobs List — Client Component (URL-driven filters)
 *
 * All filter state lives in the URL via useSearchParams.
 * Deep-links from incident chips (or browser back/forward) land directly
 * in the correct filtered view.
 *
 * Canonical URL params:
 *   anchored     — "1" | "0" | "" (all)
 *   ready        — "1" (manifest finalized only) | ""
 *   age_bucket   — "lt_1h" | "h1_24" | "d1_7" | "gt_7d"
 *   ready_age_bucket — same buckets but against manifest finalized_at
 *   status       — job status filter
 *   chain        — chain filter
 */

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

// ── Types ────────────────────────────────────────────────────────

interface CountsData {
  overall: { total: number; anchored: number; unanchored: number };
  by_chain: { chain: string; total: number; anchored: number; unanchored: number }[];
  registry_chains: { chain: string; networks_enabled: number }[];
  unanchored_age: { lt_1h: number; h1_24: number; d1_7: number; gt_7d: number };
  ready_unanchored_age: { ready_total: number; lt_1h: number; h1_24: number; d1_7: number; gt_7d: number };
}

interface PrintJob {
  job_id: string;
  status: string;
  dpi_x: number;
  dpi_y: number;
  width_px: number;
  height_px: number;
  tile_size: number;
  attestation_id: string | null;
  input_sha256: string;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
  manifest_finalized_at?: string | null;
  ready_age_hours?: number | null;
  sla_tier?: string | null;
  active_incident_id?: string | null;
  active_incident_status?: string | null;
  active_incident_severity?: string | null;
}

interface SlaMeta {
  sla_enabled: boolean;
  warn_hours: number;
  crit_hours: number;
  severe_hours: number;
}

type AnchorFilter = 'all' | 'anchored' | 'unanchored';
type AgeBucket = '' | 'lt_1h' | 'h1_24' | 'd1_7' | 'gt_7d';

// ── Chip Component ───────────────────────────────────────────────

function Chip({
  label,
  value,
  active,
  onClick,
  tone = 'neutral',
}: {
  label: string;
  value: number;
  active?: boolean;
  onClick: () => void;
  tone?: 'neutral' | 'good' | 'bad';
}) {
  const toneClasses =
    tone === 'good'
      ? 'border-green-700/50 bg-green-950/40'
      : tone === 'bad'
        ? 'border-red-700/50 bg-red-950/40'
        : 'border-arc-border-1 bg-arc-bg-2';

  const activeClasses = active
    ? 'ring-2 ring-arc-gold-1 border-arc-gold-1'
    : 'hover:border-arc-text-3';

  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border transition-all cursor-pointer ${toneClasses} ${activeClasses}`}
      title={`${label}: ${value}`}
    >
      <span className="text-arc-text-2">{label}</span>
      <span className="font-mono text-arc-text-1">{value}</span>
    </button>
  );
}

// ── Status Badge ─────────────────────────────────────────────────

function statusBadge(status: string) {
  const map: Record<string, { cls: string; label: string }> = {
    queued: { cls: 'bg-blue-900/40 text-blue-300 border-blue-700/50', label: 'Queued' },
    claimed: { cls: 'bg-yellow-900/40 text-yellow-300 border-yellow-700/50', label: 'Claimed' },
    decoding: { cls: 'bg-indigo-900/40 text-indigo-300 border-indigo-700/50', label: 'Decoding' },
    geometry: { cls: 'bg-indigo-900/40 text-indigo-300 border-indigo-700/50', label: 'Geometry' },
    color: { cls: 'bg-indigo-900/40 text-indigo-300 border-indigo-700/50', label: 'Color' },
    screening: { cls: 'bg-indigo-900/40 text-indigo-300 border-indigo-700/50', label: 'Screening' },
    packing: { cls: 'bg-indigo-900/40 text-indigo-300 border-indigo-700/50', label: 'Packing' },
    spooling: { cls: 'bg-purple-900/40 text-purple-300 border-purple-700/50', label: 'Spooling' },
    completed: { cls: 'bg-green-900/40 text-green-300 border-green-700/50', label: 'Completed' },
    failed: { cls: 'bg-red-900/40 text-red-300 border-red-700/50', label: 'Failed' },
    canceled: { cls: 'bg-gray-900/40 text-gray-300 border-gray-700/50', label: 'Canceled' },
  };
  const m = map[status] ?? { cls: 'bg-arc-bg-1 text-arc-text-2 border-arc-border-1', label: status };
  return (
    <span className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium border ${m.cls}`}>
      {m.label}
    </span>
  );
}

function anchorBadge(attestationId: string | null) {
  if (attestationId) {
    return (
      <span className="inline-flex items-center rounded px-2 py-0.5 text-xs font-medium border bg-green-900/40 text-green-300 border-green-700/50">
        Anchored
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded px-2 py-0.5 text-xs font-medium border bg-arc-bg-1 text-arc-text-3 border-arc-border-1">
        Unanchored
    </span>
  );
}

// ── SLA Cell ────────────────────────────────────────────────────

function fmtReadyAge(h: number): string {
  if (h < 1) return `${Math.round(h * 60)}m`;
  if (h < 24) return `${h.toFixed(1)}h`;
  return `${(h / 24).toFixed(1)}d`;
}

function SlaCell({
  jobId,
  hours,
  tier,
  activeIncidentId,
}: {
  jobId: string;
  hours: number | null | undefined;
  tier: string | null | undefined;
  activeIncidentId: string | null | undefined;
}) {
  const router = useRouter();

  if (hours == null) {
    return <span className="text-xs text-arc-text-3 opacity-60">—</span>;
  }

  const badgeMap: Record<string, { label: string; cls: string }> = {
    severe:   { label: 'Severe',   cls: 'bg-red-900/60 text-red-300 border-red-700/50' },
    critical: { label: 'Critical', cls: 'bg-orange-900/60 text-orange-300 border-orange-700/50' },
    warning:  { label: 'Warning',  cls: 'bg-yellow-900/60 text-yellow-300 border-yellow-700/50' },
    ok:       { label: 'OK',       cls: 'bg-green-900/40 text-green-300 border-green-700/50' },
  };
  const badge = badgeMap[tier ?? ''] ?? { label: '—', cls: 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1' };

  const actionCls = 'inline-flex items-center px-2 py-0.5 rounded-[6px] text-[10px] font-medium border border-arc-border-2 bg-arc-bg-3 text-arc-text-2 hover:text-arc-gold-1 hover:border-arc-gold-1/40 transition-colors cursor-pointer';

  async function openIncident() {
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || '';
      const res = await fetch(
        `${baseUrl}/v1/efos/rip/jobs/${encodeURIComponent(jobId)}/incidents/sla-ready-unanchored`,
        { method: 'POST' },
      );
      const json = await res.json();
      if (json?.ok && json.incident_id) {
        router.push(`/efos/incidents?status=open&job_id=${encodeURIComponent(jobId)}`);
      }
    } catch { /* non-fatal — user can retry */ }
  }

  const incidentHref = `/efos/incidents?status=open&job_id=${encodeURIComponent(jobId)}`;

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <span className="font-mono text-xs text-arc-text-2" title={`${hours.toFixed(3)} hours`}>
        {fmtReadyAge(hours)}
      </span>
      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${badge.cls}`}>
        {badge.label}
      </span>

      {activeIncidentId ? (
        <Link href={incidentHref} className={actionCls}>
          View incident ↗
        </Link>
      ) : (tier === 'warning' || tier === 'critical' || tier === 'severe') ? (
        <button onClick={openIncident} className={actionCls}>
          Open incident
        </button>
      ) : null}
    </div>
  );
}

// ── URL param helpers ────────────────────────────────────────────

const CONTROLLED_PARAMS = ['anchored', 'ready', 'chain', 'age_bucket', 'ready_age_bucket', 'status'];

function deriveFilters(sp: URLSearchParams) {
  const anchored = sp.get('anchored') ?? '';
  const ready = sp.get('ready') ?? '';
  const chain = sp.get('chain') ?? '';
  const ageBucket = (sp.get('age_bucket') ?? '') as AgeBucket;
  const readyAgeBucket = (sp.get('ready_age_bucket') ?? '') as AgeBucket;
  const statusFilter = sp.get('status') ?? '';

  const anchorFilter: AnchorFilter =
    anchored === '1' ? 'anchored' :
    anchored === '0' ? 'unanchored' : 'all';

  const readyOnly = ready === '1';

  return { anchorFilter, readyOnly, chain, ageBucket, readyAgeBucket, statusFilter };
}

// ── Incident drilldown banner helpers ──────────────────────────────

function bucketLabel(b: string): string {
  if (b === 'h1_24') return '1\u201324h ready';
  if (b === 'd1_7')  return '1\u20137d ready';
  if (b === 'gt_7d') return '> 7d ready';
  if (b === 'lt_1h') return '< 1h ready';
  return '';
}

function tierFromReadyBucket(b: string): { tier: string; tone: 'neutral' | 'warn' | 'crit' | 'sev' } {
  if (b === 'h1_24') return { tier: 'Warning',  tone: 'warn' };
  if (b === 'd1_7')  return { tier: 'Critical', tone: 'crit' };
  if (b === 'gt_7d') return { tier: 'Severe',   tone: 'sev'  };
  return { tier: 'Drilldown', tone: 'neutral' };
}

function toneStyle(tone: 'neutral' | 'warn' | 'crit' | 'sev'): React.CSSProperties {
  if (tone === 'sev')  return { background: '#2a0f0f', border: '1px solid #5a2222' };
  if (tone === 'crit') return { background: '#1f1212', border: '1px solid #4a2a2a' };
  if (tone === 'warn') return { background: '#1a1610', border: '1px solid #4a3a22' };
  return { background: '#111', border: '1px solid #333' };
}

function bannerBtn(): React.CSSProperties {
  return {
    padding: '3px 10px',
    borderRadius: 6,
    border: '1px solid rgba(255,255,255,0.18)',
    background: 'rgba(255,255,255,0.06)',
    color: '#fff',
    fontSize: 12,
    cursor: 'pointer',
    whiteSpace: 'nowrap' as const,
  };
}

// ── Inner component (uses useSearchParams) ───────────────────────

function PrintJobsListInner() {
  const sp = useSearchParams();
  const router = useRouter();

  const { anchorFilter, readyOnly, chain, ageBucket, readyAgeBucket, statusFilter } = deriveFilters(sp);

  // ── Return-to-incidents navigation ──────────────────────────
  const fromSource = sp.get('from') ?? '';
  const returnTo = sp.get('return_to') ?? '';

  // Only honour return_to when it points back to the incidents page
  const showBackToIncidents =
    fromSource === 'incidents' &&
    returnTo.startsWith('/efos/incidents');

  // Full incident-drilldown mode: from=incidents + anchored=0 + ready=1
  const isIncidentDrilldown =
    fromSource === 'incidents' &&
    anchorFilter === 'unanchored' &&
    readyOnly;

  const { tier, tone } = tierFromReadyBucket(readyAgeBucket);
  const bucketText = bucketLabel(readyAgeBucket);

  const clearDrilldown = useCallback(() => {
    const u = new URLSearchParams(sp.toString());
    ['from', 'return_to', 'cursor'].forEach((k) => u.delete(k));
    router.push('/efos/print-jobs?' + u.toString());
  }, [sp, router]);

  const [counts, setCounts] = useState<CountsData | null>(null);
  const [jobs, setJobs] = useState<PrintJob[]>([]);
  const [slaMeta, setSlaMeta] = useState<SlaMeta | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const baseUrl = process.env.NEXT_PUBLIC_API_URL || '';

  // ── URL writer ────────────────────────────────────────────

  const setFilters = useCallback((next: Record<string, string>) => {
    const u = new URLSearchParams();
    // Apply next params (skip empty values)
    Object.entries(next).forEach(([k, v]) => {
      if (v) u.set(k, v);
    });
    // Preserve return-to context across filter changes so
    // "← Back to Incidents" stays visible while drilling
    if (fromSource === 'incidents' && returnTo) {
      u.set('from', 'incidents');
      u.set('return_to', returnTo);
    }
    router.push(`/efos/print-jobs?${u.toString()}`);
  }, [router, fromSource, returnTo]);

  // ── Fetch Counts ──────────────────────────────────────────

  const refreshCounts = useCallback(async () => {
    try {
      const res = await fetch(`${baseUrl}/v1/efos/print/jobs/counts`, {
        cache: 'no-store',
      });
      const json = await res.json();
      if (json?.ok && json?.data) {
        setCounts(json.data as CountsData);
      }
    } catch {
      // counts are non-critical — silently fail
    }
  }, [baseUrl]);

  // ── Fetch Jobs (driven by URL params) ─────────────────────

  const refreshJobs = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (statusFilter) params.set('status', statusFilter);
      if (anchorFilter === 'anchored') params.set('anchored', '1');
      if (anchorFilter === 'unanchored') params.set('anchored', '0');
      if (anchorFilter === 'unanchored' && ageBucket) params.set('age_bucket', ageBucket);
      if (readyOnly) params.set('ready', '1');
      if (readyAgeBucket) params.set('ready_age_bucket', readyAgeBucket);
      if (chain) params.set('chain', chain);
      const res = await fetch(`${baseUrl}/v1/efos/rip/jobs?${params}`, {
        cache: 'no-store',
      });
      const json = await res.json();
      if (json?.ok && json?.data) {
        setJobs(json.data.jobs ?? []);
        if (json.data.meta) setSlaMeta(json.data.meta);
      } else {
        setJobs([]);
      }
    } catch (e: unknown) {
      setErr((e as Error).message ?? 'Failed to load jobs');
    } finally {
      setLoading(false);
    }
  }, [baseUrl, statusFilter, anchorFilter, ageBucket, readyOnly, readyAgeBucket, chain]);

  // ── Re-fetch when URL params change ───────────────────────

  useEffect(() => {
    refreshCounts();
    refreshJobs();
  }, [refreshCounts, refreshJobs]);

  // Show finalized_at column when in ready mode
  const showFinalized = readyOnly || !!readyAgeBucket;
  // Show SLA column when viewing ready-but-unanchored jobs
  const showSla = readyOnly || !!readyAgeBucket;

  // ── Filter setters (write to URL) ─────────────────────────

  const setAll = () => setFilters({});

  const setAnchored = () => setFilters({ anchored: '1' });

  const setUnanchored = () => setFilters({ anchored: '0' });

  const setChainFilter = (c: string, anchor: AnchorFilter) => {
    setFilters({ anchored: anchor === 'anchored' ? '1' : '0', chain: c });
  };

  const setAgeBucketFilter = (bucket: AgeBucket) => {
    setFilters({ anchored: '0', age_bucket: bucket });
  };

  const setReadyAgeBucketFilter = (bucket: AgeBucket) => {
    setFilters({ anchored: '0', ready: '1', ready_age_bucket: bucket });
  };

  const setStatusFilterParam = (s: string) => {
    // Preserve current anchor/age params when changing status
    const next: Record<string, string> = {};
    if (anchorFilter === 'anchored') next.anchored = '1';
    if (anchorFilter === 'unanchored') next.anchored = '0';
    if (readyOnly) next.ready = '1';
    if (ageBucket) next.age_bucket = ageBucket;
    if (readyAgeBucket) next.ready_age_bucket = readyAgeBucket;
    if (chain) next.chain = chain;
    if (s) next.status = s;
    setFilters(next);
  };

  const setAnchorFromDropdown = (val: AnchorFilter) => {
    const next: Record<string, string> = {};
    if (val === 'anchored') next.anchored = '1';
    if (val === 'unanchored') next.anchored = '0';
    if (statusFilter) next.status = statusFilter;
    setFilters(next);
  };

  const handleRefresh = async () => {
    await refreshCounts();
    await refreshJobs();
  };

  // ── Render ────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      {/* Incident drilldown banner — mode indicator with tier + nav actions */}
      {isIncidentDrilldown && (
        <div
          style={{
            marginTop: 0,
            padding: '10px 14px',
            borderRadius: 12,
            color: '#fff',
            ...toneStyle(tone),
            display: 'flex',
            gap: 10,
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
          }}
        >
          {/* Left: context labels */}
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11, opacity: 0.7, textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
              Incident drilldown
            </span>

            <span style={{
              padding: '2px 8px',
              borderRadius: 999,
              border: '1px solid rgba(255,255,255,0.18)',
              fontSize: 12,
              fontWeight: 700,
            }}>
              Tier: {tier}{bucketText ? ` \u2022 ${bucketText}` : ''}
            </span>

            <span style={{ fontSize: 12, opacity: 0.75 }}>
              Ready-but-unanchored jobs (manifest finalized, not anchored)
            </span>
          </div>

          {/* Right: navigation actions */}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {showBackToIncidents && (
              <button
                onClick={() => router.push(returnTo)}
                style={bannerBtn()}
                title={`Return to: ${returnTo}`}
              >
                \u2190 Back to Incidents
              </button>
            )}
            <button onClick={clearDrilldown} style={bannerBtn()}>
              Clear drilldown
            </button>
          </div>
        </div>
      )}

      {/* Fallback back-button: from=incidents with return_to but NOT in drilldown mode */}
      {!isIncidentDrilldown && showBackToIncidents && (
        <button
          onClick={() => router.push(returnTo)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-arc-border-2 bg-arc-bg-2 text-arc-text-2 hover:text-arc-gold-1 hover:border-arc-gold-1/40 transition-colors"
        >
          <span>\u2190</span>
          <span>Back to Incidents</span>
        </button>
      )}

      {/* Counts Chips */}
      {counts && (
        <div className="space-y-3">
          {/* Overall + per-chain chips */}
          <div className="flex flex-wrap gap-2">
            <Chip
              label="All"
              value={counts.overall.total}
              active={anchorFilter === 'all' && !chain}
              onClick={setAll}
              tone="neutral"
            />
            <Chip
              label="Anchored"
              value={counts.overall.anchored}
              active={anchorFilter === 'anchored' && !chain}
              onClick={setAnchored}
              tone="good"
            />
            <Chip
              label="Unanchored"
              value={counts.overall.unanchored}
              active={anchorFilter === 'unanchored' && !chain && !ageBucket && !readyAgeBucket}
              onClick={setUnanchored}
              tone="bad"
            />

            {/* Separator */}
            {counts.by_chain.length > 0 && (
              <div className="w-px h-6 self-center bg-arc-border-1 mx-1" />
            )}

            {/* Per-chain chips */}
            {counts.by_chain.map((c) => (
              <React.Fragment key={c.chain}>
                <Chip
                  label={`${c.chain} anchored`}
                  value={c.anchored}
                  active={anchorFilter === 'anchored' && chain === c.chain}
                  onClick={() => setChainFilter(c.chain, 'anchored')}
                  tone="good"
                />
                <Chip
                  label={`${c.chain} unanchored`}
                  value={c.unanchored}
                  active={anchorFilter === 'unanchored' && chain === c.chain}
                  onClick={() => setChainFilter(c.chain, 'unanchored')}
                  tone="bad"
                />
              </React.Fragment>
            ))}
          </div>

          {/* Age bucket chips */}
          <div className="border-t border-arc-border-1 pt-3 space-y-2">
            <div className="text-xs font-medium text-arc-text-3">
              Unanchored age (job{' '}
              <span className="font-mono">created_at</span>)
            </div>
            <div className="flex flex-wrap gap-2">
              <Chip
                label="&lt; 1h"
                value={counts.unanchored_age.lt_1h}
                active={anchorFilter === 'unanchored' && ageBucket === 'lt_1h'}
                onClick={() => setAgeBucketFilter('lt_1h')}
                tone="bad"
              />
              <Chip
                label="1–24h"
                value={counts.unanchored_age.h1_24}
                active={anchorFilter === 'unanchored' && ageBucket === 'h1_24'}
                onClick={() => setAgeBucketFilter('h1_24')}
                tone="bad"
              />
              <Chip
                label="1–7d"
                value={counts.unanchored_age.d1_7}
                active={anchorFilter === 'unanchored' && ageBucket === 'd1_7'}
                onClick={() => setAgeBucketFilter('d1_7')}
                tone="bad"
              />
              <Chip
                label="&gt; 7d"
                value={counts.unanchored_age.gt_7d}
                active={anchorFilter === 'unanchored' && ageBucket === 'gt_7d'}
                onClick={() => setAgeBucketFilter('gt_7d')}
                tone="bad"
              />
            </div>

            <div className="text-xs font-medium text-arc-text-3 pt-1">
              Ready-to-anchor age (manifest{' '}
              <span className="font-mono">finalized_at</span>) ·{' '}
              ready_total:{' '}
              <span className="font-mono text-arc-text-1">{counts.ready_unanchored_age.ready_total}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Chip
                label="&lt; 1h ready"
                value={counts.ready_unanchored_age.lt_1h}
                active={anchorFilter === 'unanchored' && readyOnly && readyAgeBucket === 'lt_1h'}
                onClick={() => setReadyAgeBucketFilter('lt_1h')}
                tone="neutral"
              />
              <Chip
                label="1–24h ready"
                value={counts.ready_unanchored_age.h1_24}
                active={anchorFilter === 'unanchored' && readyOnly && readyAgeBucket === 'h1_24'}
                onClick={() => setReadyAgeBucketFilter('h1_24')}
                tone="neutral"
              />
              <Chip
                label="1–7d ready"
                value={counts.ready_unanchored_age.d1_7}
                active={anchorFilter === 'unanchored' && readyOnly && readyAgeBucket === 'd1_7'}
                onClick={() => setReadyAgeBucketFilter('d1_7')}
                tone="neutral"
              />
              <Chip
                label="&gt; 7d ready"
                value={counts.ready_unanchored_age.gt_7d}
                active={anchorFilter === 'unanchored' && readyOnly && readyAgeBucket === 'gt_7d'}
                onClick={() => setReadyAgeBucketFilter('gt_7d')}
                tone="neutral"
              />
            </div>
          </div>
        </div>
      )}

      {/* Filters Row */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-card)] border border-arc-border-1 p-4 flex flex-wrap gap-4 items-end">
        <div>
          <label className="block text-xs font-medium text-arc-text-3 mb-1">Status</label>
          <select
            className="bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-3 py-1.5 text-sm text-arc-text-1"
            value={statusFilter}
            onChange={(e) => setStatusFilterParam(e.target.value)}
          >
            <option value="">All</option>
            <option value="queued">Queued</option>
            <option value="claimed">Claimed</option>
            <option value="decoding">Decoding</option>
            <option value="completed">Completed</option>
            <option value="failed">Failed</option>
            <option value="canceled">Canceled</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-arc-text-3 mb-1">Anchor</label>
          <select
            className="bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-3 py-1.5 text-sm text-arc-text-1"
            value={anchorFilter}
            onChange={(e) => setAnchorFromDropdown(e.target.value as AnchorFilter)}
          >
            <option value="all">All</option>
            <option value="anchored">Anchored</option>
            <option value="unanchored">Unanchored</option>
          </select>
        </div>
        <button
          onClick={handleRefresh}
          disabled={loading}
          className="px-4 py-1.5 bg-arc-gold-1 text-arc-black text-sm font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-50 transition-colors"
        >
          {loading ? 'Loading...' : 'Refresh'}
        </button>
        {err && (
          <span className="text-arc-danger text-sm">{err}</span>
        )}
      </div>

      {/* Jobs Table */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-card)] border border-arc-border-1 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-arc-border-1 bg-arc-bg-1">
                <th className="text-left px-4 py-3 font-medium text-arc-text-3">Job ID</th>
                <th className="text-left px-4 py-3 font-medium text-arc-text-3">Status</th>
                <th className="text-left px-4 py-3 font-medium text-arc-text-3">Anchor</th>
                <th className="text-left px-4 py-3 font-medium text-arc-text-3">DPI</th>
                <th className="text-left px-4 py-3 font-medium text-arc-text-3">Size (px)</th>
                <th className="text-left px-4 py-3 font-medium text-arc-text-3">Tile</th>
                <th className="text-left px-4 py-3 font-medium text-arc-text-3">Input SHA</th>
                {showFinalized && (
                  <th className="text-left px-4 py-3 font-medium text-arc-text-3">Finalized</th>
                )}
                {showSla && (
                  <th className="text-left px-4 py-3 font-medium text-arc-text-3">SLA</th>
                )}
                <th className="text-left px-4 py-3 font-medium text-arc-text-3">Created</th>
                <th className="text-left px-4 py-3 font-medium text-arc-text-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-arc-border-1">
              {jobs.length === 0 && (
                <tr>
                  <td colSpan={9 + (showFinalized ? 1 : 0) + (showSla ? 1 : 0)} className="px-4 py-8 text-center text-arc-text-3">
                    {loading ? 'Loading...' : 'No print jobs found'}
                  </td>
                </tr>
              )}
              {jobs.map((job) => (
                <tr key={job.job_id} className="hover:bg-arc-bg-1 transition-colors">
                  <td className="px-4 py-3 font-mono text-xs text-arc-text-2">
                    {job.job_id.length > 16 ? `${job.job_id.slice(0, 16)}...` : job.job_id}
                  </td>
                  <td className="px-4 py-3">{statusBadge(job.status)}</td>
                  <td className="px-4 py-3">{anchorBadge(job.attestation_id)}</td>
                  <td className="px-4 py-3 font-mono text-xs text-arc-text-2">
                    {job.dpi_x}x{job.dpi_y}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-arc-text-2">
                    {job.width_px?.toLocaleString()}x{job.height_px?.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-arc-text-2">
                    {job.tile_size}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-arc-text-3">
                    {job.input_sha256 ? `${job.input_sha256.slice(0, 12)}...` : '--'}
                  </td>
                  {showFinalized && (
                    <td className="px-4 py-3 font-mono text-xs text-arc-text-3 whitespace-nowrap">
                      {job.manifest_finalized_at
                        ? new Date(job.manifest_finalized_at).toLocaleString()
                        : '—'}
                    </td>
                  )}
                  {showSla && (
                    <td className="px-4 py-3 whitespace-nowrap">
                      <SlaCell
                        jobId={job.job_id}
                        hours={job.ready_age_hours}
                        tier={job.sla_tier}
                        activeIncidentId={job.active_incident_id}
                      />
                    </td>
                  )}
                  <td className="px-4 py-3 text-xs text-arc-text-3 whitespace-nowrap">
                    {new Date(job.created_at).toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/efos-print?job=${job.job_id}`}
                      className="text-arc-gold-1 hover:text-arc-gold-2 text-xs font-medium transition-colors"
                    >
                      Dashboard →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {jobs.length > 0 && (
        <p className="text-xs text-arc-text-3 text-right">
          Showing {jobs.length} job{jobs.length !== 1 ? 's' : ''}
        </p>
      )}
    </div>
  );
}

// ── Exported wrapper with Suspense (required for useSearchParams) ──

export default function PrintJobsList() {
  return (
    <Suspense fallback={<div className="text-arc-text-3 text-sm py-8 text-center">Loading filters…</div>}>
      <PrintJobsListInner />
    </Suspense>
  );
}
