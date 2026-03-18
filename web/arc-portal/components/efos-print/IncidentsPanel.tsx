'use client';

/**
 * EFOS SLA Incidents Panel — Client Component
 *
 * Fetches incident counts + list from the API.
 * Displays status/severity chips, incident table, and ack/resolve actions.
 * Severity chips deep-link to the Jobs List with canonical query params.
 */

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';

// ── Types ────────────────────────────────────────────────────────

interface DrilldownHrefs {
  ready_unanchored: string;
  warning: string;
  critical: string;
  severe: string;
}

interface IncidentCounts {
  total: number;
  open: number;
  acknowledged: number;
  resolved: number;
  severe_active: number;
  critical_active: number;
  warning_active: number;
  drilldowns: DrilldownHrefs;
}

interface Incident {
  incident_id: string;
  incident_key: string;
  kind: string;
  severity: 'warning' | 'critical' | 'severe';
  status: 'open' | 'acknowledged' | 'resolved';
  job_id: string;
  attestation_id: string | null;
  manifest_id: string | null;
  chain: string | null;
  network: string | null;
  first_detected_at: string;
  last_detected_at: string;
  detected_count: number;
  ready_finalized_at: string | null;
  ready_age_hours: number | null;
  message: string;
  details_json: string;
  acknowledged_at: string | null;
  acknowledged_by: string | null;
  resolved_at: string | null;
  resolved_by: string | null;
  created_at: string;
  updated_at: string;
  drilldown_query: Record<string, string> | null;
  drilldown_href: string | null;
}

type StatusFilter = '' | 'open' | 'acknowledged' | 'resolved';
type SeverityFilter = '' | 'warning' | 'critical' | 'severe';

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
  tone?: 'neutral' | 'good' | 'bad' | 'warn';
}) {
  const toneClasses =
    tone === 'good'
      ? 'border-green-700/50 bg-green-950/40'
      : tone === 'bad'
        ? 'border-red-700/50 bg-red-950/40'
        : tone === 'warn'
          ? 'border-yellow-700/50 bg-yellow-950/40'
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

// ── Drilldown Chip (Link-based) ─────────────────────────────────

function DrillChip({
  href,
  label,
  value,
  tone = 'neutral',
}: {
  href: string;
  label: string;
  value: number;
  tone?: 'neutral' | 'bad' | 'warn';
}) {
  if (value === 0) return null;

  const toneClasses =
    tone === 'bad'
      ? 'border-red-700/50 bg-red-950/40'
      : tone === 'warn'
        ? 'border-yellow-700/50 bg-yellow-950/40'
        : 'border-arc-border-1 bg-arc-bg-2';

  return (
    <Link
      href={href}
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border transition-all hover:ring-2 hover:ring-arc-gold-1 hover:border-arc-gold-1 ${toneClasses}`}
      title={`View ${value} ${label} jobs in Jobs List`}
    >
      <span className="text-arc-text-2">{label}</span>
      <span className="font-mono text-arc-text-1">{value}</span>
      <span className="text-arc-text-3">→</span>
    </Link>
  );
}

// ── Severity Badge ───────────────────────────────────────────────

function severityBadge(severity: string) {
  const map: Record<string, { bg: string; text: string }> = {
    severe: { bg: 'bg-red-900/60 border-red-700/50', text: 'text-red-300' },
    critical: { bg: 'bg-orange-900/60 border-orange-700/50', text: 'text-orange-300' },
    warning: { bg: 'bg-yellow-900/60 border-yellow-700/50', text: 'text-yellow-300' },
  };
  const s = map[severity] ?? { bg: 'bg-arc-bg-3 border-arc-border-1', text: 'text-arc-text-2' };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${s.bg} ${s.text}`}>
      {severity}
    </span>
  );
}

// ── Status Badge ─────────────────────────────────────────────────

function statusBadge(status: string) {
  const map: Record<string, { bg: string; text: string }> = {
    open: { bg: 'bg-red-900/40 border-red-700/50', text: 'text-red-300' },
    acknowledged: { bg: 'bg-yellow-900/40 border-yellow-700/50', text: 'text-yellow-300' },
    resolved: { bg: 'bg-green-900/40 border-green-700/50', text: 'text-green-300' },
  };
  const s = map[status] ?? { bg: 'bg-arc-bg-3 border-arc-border-1', text: 'text-arc-text-2' };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${s.bg} ${s.text}`}>
      {status}
    </span>
  );
}

// ── API Base ─────────────────────────────────────────────────────

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? '';

// ── Main Component ───────────────────────────────────────────────

export default function IncidentsPanel() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  /**
   * Append from=incidents & return_to=<encoded current view> to any
   * drilldown href so the Jobs List can render a "← Back to Incidents"
   * button that restores this exact view (filters + paging).
   */
  const withReturn = useCallback(
    (baseHref: string): string => {
      // Build the current incidents view path including query params
      const currentQuery = searchParams.toString();
      const returnTo = currentQuery ? `${pathname}?${currentQuery}` : pathname;

      const sep = baseHref.includes('?') ? '&' : '?';
      return `${baseHref}${sep}from=incidents&return_to=${encodeURIComponent(returnTo)}`;
    },
    [pathname, searchParams],
  );

  const [counts, setCounts] = useState<IncidentCounts | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('open');
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('');

  // ── Fetch counts ──────────────────────────────────────────────

  const fetchCounts = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/v1/efos/incidents/counts`);
      const body = await res.json();
      if (body.ok && body.data) {
        setCounts(body.data);
      }
    } catch {
      /* best-effort */
    }
  }, []);

  // ── Fetch list ────────────────────────────────────────────────

  const fetchList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (severityFilter) params.set('severity', severityFilter);
      params.set('limit', '50');

      const res = await fetch(`${API_BASE}/v1/efos/incidents?${params}`);
      const body = await res.json();
      if (body.ok && body.data) {
        setIncidents(body.data.incidents ?? []);
        setTotal(body.data.total ?? 0);
      } else {
        setError(body.reason ?? 'Failed to load incidents');
      }
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, severityFilter]);

  useEffect(() => {
    fetchCounts();
    fetchList();
  }, [fetchCounts, fetchList]);

  // ── Actions ───────────────────────────────────────────────────

  const acknowledgeIncident = async (id: string) => {
    setActing(id);
    try {
      await fetch(`${API_BASE}/v1/efos/incidents/${id}/ack`, { method: 'POST' });
      await Promise.all([fetchCounts(), fetchList()]);
    } catch {
      /* silent */
    } finally {
      setActing(null);
    }
  };

  const resolveIncident = async (id: string) => {
    setActing(id);
    try {
      await fetch(`${API_BASE}/v1/efos/incidents/${id}/resolve`, { method: 'POST' });
      await Promise.all([fetchCounts(), fetchList()]);
    } catch {
      /* silent */
    } finally {
      setActing(null);
    }
  };

  // ── Format helpers ────────────────────────────────────────────

  const fmtAge = (hours: number | null) => {
    if (hours === null || hours === undefined) return '—';
    if (hours < 1) return `${Math.round(hours * 60)}m`;
    if (hours < 24) return `${hours.toFixed(1)}h`;
    return `${(hours / 24).toFixed(1)}d`;
  };

  const fmtTime = (iso: string | null) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString(undefined, {
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  // ── Render ────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      {/* ── Counts Chips ──────────────────────────────────────── */}
      {counts && (
        <div className="space-y-3">
          {/* Status row */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mr-2">Status</span>
            <Chip
              label="All"
              value={counts.total}
              active={statusFilter === ''}
              onClick={() => setStatusFilter('')}
            />
            <Chip
              label="Open"
              value={counts.open}
              active={statusFilter === 'open'}
              onClick={() => setStatusFilter('open')}
              tone={counts.open > 0 ? 'bad' : 'neutral'}
            />
            <Chip
              label="Acknowledged"
              value={counts.acknowledged}
              active={statusFilter === 'acknowledged'}
              onClick={() => setStatusFilter('acknowledged')}
              tone={counts.acknowledged > 0 ? 'warn' : 'neutral'}
            />
            <Chip
              label="Resolved"
              value={counts.resolved}
              active={statusFilter === 'resolved'}
              onClick={() => setStatusFilter('resolved')}
              tone="good"
            />
          </div>

          {/* Severity row */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mr-2">Severity</span>
            <Chip
              label="All"
              value={counts.severe_active + counts.critical_active + counts.warning_active}
              active={severityFilter === ''}
              onClick={() => setSeverityFilter('')}
            />
            <Chip
              label="Severe"
              value={counts.severe_active}
              active={severityFilter === 'severe'}
              onClick={() => setSeverityFilter('severe')}
              tone={counts.severe_active > 0 ? 'bad' : 'neutral'}
            />
            <Chip
              label="Critical"
              value={counts.critical_active}
              active={severityFilter === 'critical'}
              onClick={() => setSeverityFilter('critical')}
              tone={counts.critical_active > 0 ? 'bad' : 'neutral'}
            />
            <Chip
              label="Warning"
              value={counts.warning_active}
              active={severityFilter === 'warning'}
              onClick={() => setSeverityFilter('warning')}
              tone={counts.warning_active > 0 ? 'warn' : 'neutral'}
            />
          </div>

          {/* Drilldown row — server-supplied canonical deep-links into Jobs List */}
          {counts.drilldowns && (counts.severe_active > 0 || counts.critical_active > 0 || counts.warning_active > 0) && (
            <div className="flex flex-wrap items-center gap-2 border-t border-arc-border-1 pt-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mr-2">Drill-down</span>
              <DrillChip
                href={withReturn(counts.drilldowns.severe)}
                label="Severe → Jobs"
                value={counts.severe_active}
                tone="bad"
              />
              <DrillChip
                href={withReturn(counts.drilldowns.critical)}
                label="Critical → Jobs"
                value={counts.critical_active}
                tone="bad"
              />
              <DrillChip
                href={withReturn(counts.drilldowns.warning)}
                label="Warning → Jobs"
                value={counts.warning_active}
                tone="warn"
              />
            </div>
          )}
        </div>
      )}

      {/* ── Error ─────────────────────────────────────────────── */}
      {error && (
        <div className="rounded-lg border border-red-700/50 bg-red-950/20 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {/* ── Incident Table ────────────────────────────────────── */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-arc-border-1 bg-arc-bg-1/50">
                <th className="px-4 py-3 font-medium text-arc-text-3 text-xs uppercase tracking-wider">Severity</th>
                <th className="px-4 py-3 font-medium text-arc-text-3 text-xs uppercase tracking-wider">Status</th>
                <th className="px-4 py-3 font-medium text-arc-text-3 text-xs uppercase tracking-wider">Job</th>
                <th className="px-4 py-3 font-medium text-arc-text-3 text-xs uppercase tracking-wider">Age</th>
                <th className="px-4 py-3 font-medium text-arc-text-3 text-xs uppercase tracking-wider">Detections</th>
                <th className="px-4 py-3 font-medium text-arc-text-3 text-xs uppercase tracking-wider">Last Seen</th>
                <th className="px-4 py-3 font-medium text-arc-text-3 text-xs uppercase tracking-wider">Message</th>
                <th className="px-4 py-3 font-medium text-arc-text-3 text-xs uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-arc-border-1">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-arc-text-3">
                    Loading…
                  </td>
                </tr>
              ) : incidents.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-arc-text-3">
                    {statusFilter === 'open' ? 'No open incidents — all clear.' : 'No incidents match the current filter.'}
                  </td>
                </tr>
              ) : (
                incidents.map((inc) => (
                  <tr key={inc.incident_id} className="hover:bg-arc-bg-3/50 transition-colors">
                    <td className="px-4 py-3">{severityBadge(inc.severity)}</td>
                    <td className="px-4 py-3">{statusBadge(inc.status)}</td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-xs text-arc-text-1" title={inc.job_id}>
                        {inc.job_id.slice(0, 12)}…
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-arc-text-2">
                      {fmtAge(inc.ready_age_hours)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-arc-text-2">
                      {inc.detected_count}×
                    </td>
                    <td className="px-4 py-3 text-xs text-arc-text-2">
                      {fmtTime(inc.last_detected_at)}
                    </td>
                    <td className="px-4 py-3 text-xs text-arc-text-2 max-w-xs truncate" title={inc.message}>
                      {inc.message}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {/* Incident detail page link */}
                        <Link
                          href={withReturn(`/efos/incidents/${inc.incident_id}`)}
                          className="px-2 py-1 text-[10px] font-medium rounded-md border border-arc-border-2 bg-arc-bg-3 text-arc-text-2 hover:text-arc-gold-1 hover:border-arc-gold-1/40 transition-colors"
                          title="View incident detail"
                        >
                          View
                        </Link>
                        {/* Drilldown link — one click to filtered Jobs List */}
                        {inc.drilldown_href && (
                          <Link
                            href={withReturn(inc.drilldown_href)}
                            className="px-2 py-1 text-[10px] font-medium rounded-md border border-arc-border-2 bg-arc-bg-3 text-arc-text-2 hover:text-arc-gold-1 hover:border-arc-gold-1/40 transition-colors"
                            title="View matching jobs"
                          >
                            Jobs →
                          </Link>
                        )}
                        {inc.status === 'open' && (
                          <button
                            onClick={() => acknowledgeIncident(inc.incident_id)}
                            disabled={acting === inc.incident_id}
                            className="px-2 py-1 text-[10px] font-medium rounded-md border border-yellow-700/50 bg-yellow-950/30 text-yellow-300 hover:bg-yellow-900/40 transition-colors disabled:opacity-50"
                          >
                            {acting === inc.incident_id ? '…' : 'Ack'}
                          </button>
                        )}
                        {inc.status !== 'resolved' && (
                          <button
                            onClick={() => resolveIncident(inc.incident_id)}
                            disabled={acting === inc.incident_id}
                            className="px-2 py-1 text-[10px] font-medium rounded-md border border-green-700/50 bg-green-950/30 text-green-300 hover:bg-green-900/40 transition-colors disabled:opacity-50"
                          >
                            {acting === inc.incident_id ? '…' : 'Resolve'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Footer — total count */}
        {!loading && incidents.length > 0 && (
          <div className="border-t border-arc-border-1 px-4 py-2 text-xs text-arc-text-3">
            Showing {incidents.length} of {total} incident{total !== 1 ? 's' : ''}
          </div>
        )}
      </div>
    </div>
  );
}
