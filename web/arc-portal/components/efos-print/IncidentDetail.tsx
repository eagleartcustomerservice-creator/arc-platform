'use client';

/**
 * EFOS Incident Detail — Client Component
 *
 * Fetches a single incident by ID from GET /v1/efos/incidents/:id.
 * Displays full incident data: severity/status badges, timestamps,
 * parsed details JSON, and action buttons (Ack, Resolve).
 * Supports drilldown links to Jobs List and back-navigation
 * via return_to param for lossless view restoration.
 */

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

// ── Types ────────────────────────────────────────────────────────

interface VerifiedBreachEvent {
  event_id: string;
  attestation_id: string | null;
  kind: string;
  severity: string;
  status: string;
  threshold_hours: number;
  incident_id: string;
  job_id: string;
  payload_json: string;
  created_at: string;
  prev_event_hash: string | null;
  event_hash: string;
  expected_prev_hash: string | null;
  expected_event_hash: string;
  prev_hash_ok: boolean;
  event_hash_ok: boolean;
  payload_json_ok: boolean;
  schema_ok: boolean;
  schema_errors: string[];
  xref_ok: boolean;
  xref_errors: string[];
  valid: boolean;
}

interface ChainSummary {
  chain_ok: boolean;
  count: number;
  head_event_hash: string | null;
  tail_event_hash: string | null;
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
  details: Record<string, unknown>;
  details_json: string | null;
  drilldown_query: Record<string, string> | null;
  drilldown_href: string | null;
  acknowledged_at: string | null;
  acknowledged_by: string | null;
  resolved_at: string | null;
  resolved_by: string | null;
  created_at: string;
  updated_at: string;
}

// ── Helpers ──────────────────────────────────────────────────────

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? '';

function severityBadge(severity: string) {
  const map: Record<string, { bg: string; text: string }> = {
    severe: { bg: 'bg-red-900/60 border-red-700/50', text: 'text-red-300' },
    critical: { bg: 'bg-orange-900/60 border-orange-700/50', text: 'text-orange-300' },
    warning: { bg: 'bg-yellow-900/60 border-yellow-700/50', text: 'text-yellow-300' },
  };
  const s = map[severity] ?? { bg: 'bg-arc-bg-3 border-arc-border-1', text: 'text-arc-text-2' };
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold uppercase border ${s.bg} ${s.text}`}>
      {severity}
    </span>
  );
}

function statusBadge(status: string) {
  const map: Record<string, { bg: string; text: string }> = {
    open: { bg: 'bg-red-900/40 border-red-700/50', text: 'text-red-300' },
    acknowledged: { bg: 'bg-yellow-900/40 border-yellow-700/50', text: 'text-yellow-300' },
    resolved: { bg: 'bg-green-900/40 border-green-700/50', text: 'text-green-300' },
  };
  const s = map[status] ?? { bg: 'bg-arc-bg-3 border-arc-border-1', text: 'text-arc-text-2' };
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold uppercase border ${s.bg} ${s.text}`}>
      {status}
    </span>
  );
}

function fmtTime(iso: string | null) {
  if (!iso) return '\u2014';
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: 'numeric', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
  } catch {
    return iso;
  }
}

function fmtAge(hours: number | null) {
  if (hours === null || hours === undefined) return '\u2014';
  if (hours < 1) return `${Math.round(hours * 60)}m`;
  if (hours < 24) return `${hours.toFixed(1)}h`;
  return `${(hours / 24).toFixed(1)}d`;
}

// ── Field Component ──────────────────────────────────────────────

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-3">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-1">{label}</div>
      <div className={`text-sm text-arc-text-1 ${mono ? 'font-mono' : ''} break-all`}>{value}</div>
    </div>
  );
}

// ── Copy Button ─────────────────────────────────────────────────

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* noop */ }
  };
  return (
    <button
      onClick={copy}
      title="Copy to clipboard"
      className="px-1.5 py-0.5 text-[10px] rounded border border-arc-border-2 bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1 hover:border-arc-gold-1/40 transition-colors"
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

// ── Inner Component ──────────────────────────────────────────────

function IncidentDetailInner({ incidentId }: { incidentId: string }) {
  const router = useRouter();
  const sp = useSearchParams();

  const returnToRaw = sp.get('return_to') ?? '';
  const returnTo = returnToRaw || '/efos/incidents';

  const [incident, setIncident] = useState<Incident | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);

  // Chain verification state
  const [chainSummary, setChainSummary] = useState<ChainSummary | null>(null);
  const [chainEvents, setChainEvents] = useState<VerifiedBreachEvent[]>([]);
  const [chainLoading, setChainLoading] = useState(false);
  const [chainError, setChainError] = useState<string | null>(null);

  // ── Fetch ────────────────────────────────────────────

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/v1/efos/incidents/${encodeURIComponent(incidentId)}`);
      const body = await res.json();
      if (body.ok && body.data?.incident) {
        setIncident(body.data.incident as Incident);
      } else {
        setError(body.reason ?? body.error?.message ?? 'Incident not found');
      }
    } catch (e: unknown) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [incidentId]);

  // ── Chain loader ─────────────────────────────────────────
  const loadChain = useCallback(async () => {
    setChainLoading(true);
    setChainError(null);
    try {
      const res = await fetch(
        `${API_BASE}/v1/efos/forensic/incident/${encodeURIComponent(incidentId)}/chain`,
      );
      const body = await res.json();
      if (body.ok && body.data) {
        setChainSummary(body.data.summary as ChainSummary);
        setChainEvents((body.data.events ?? []) as VerifiedBreachEvent[]);
      } else {
        setChainError(body.reason ?? 'Failed to load chain');
      }
    } catch (e: unknown) {
      setChainError((e as Error).message);
    } finally {
      setChainLoading(false);
    }
  }, [incidentId]);

  useEffect(() => {
    load();
  }, [load]);

  // Load chain after incident loads successfully
  useEffect(() => {
    if (incident) {
      loadChain();
    }
  }, [incident, loadChain]);

  // ── Actions ──────────────────────────────────────────

  const act = async (action: 'ack' | 'resolve') => {
    if (!incident) return;
    setActing(true);
    setError(null);
    try {
      const res = await fetch(
        `${API_BASE}/v1/efos/incidents/${encodeURIComponent(incident.incident_id)}/${action}`,
        { method: 'POST' },
      );
      const body = await res.json();
      if (res.status >= 400 && body?.reason) {
        setError(body.reason);
      }
      await load();
    } catch (e: unknown) {
      setError((e as Error).message);
    } finally {
      setActing(false);
    }
  };

  // Append return context to drilldown links
  const withReturn = (href: string): string => {
    const currentPath = `/efos/incidents/${incidentId}`;
    const sep = href.includes('?') ? '&' : '?';
    return `${href}${sep}from=incidents&return_to=${encodeURIComponent(currentPath)}`;
  };

  // ── Render ───────────────────────────────────────────

  return (
    <div className="space-y-6">
      {/* Top bar: back + refresh */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <button
            onClick={() => router.push(returnTo)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-arc-border-2 bg-arc-bg-2 text-arc-text-2 hover:text-arc-gold-1 hover:border-arc-gold-1/40 transition-colors"
          >
            <span>{'\u2190'}</span>
            <span>Back to Incidents</span>
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => load()}
            disabled={loading || acting}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-arc-border-2 bg-arc-bg-2 text-arc-text-2 hover:text-arc-text-1 transition-colors disabled:opacity-50"
          >
            {loading ? 'Loading\u2026' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-lg border border-red-700/50 bg-red-950/20 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {/* Loading */}
      {loading && !incident && (
        <div className="text-center text-arc-text-3 py-12">Loading incident\u2026</div>
      )}

      {/* Main content */}
      {incident && (
        <>
          {/* Header card: severity + status + kind + message */}
          <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5">
            <div className="flex flex-wrap items-center gap-3 mb-4">
              {severityBadge(incident.severity)}
              {statusBadge(incident.status)}
              <span className="text-xs font-mono text-arc-text-3">{incident.kind}</span>
            </div>

            <h2 className="text-lg font-semibold text-arc-text-1 mb-2">{incident.message}</h2>

            <div className="flex items-center gap-2 text-xs text-arc-text-3">
              <span className="font-mono">{incident.incident_id}</span>
            </div>

            {/* Actions */}
            <div className="flex flex-wrap gap-2 mt-4 pt-4 border-t border-arc-border-1">
              {incident.status === 'open' && (
                <button
                  onClick={() => act('ack')}
                  disabled={acting}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-yellow-700/50 bg-yellow-950/30 text-yellow-300 hover:bg-yellow-900/40 transition-colors disabled:opacity-50"
                >
                  {acting ? '\u2026' : 'Acknowledge'}
                </button>
              )}
              {incident.status !== 'resolved' && (
                <button
                  onClick={() => act('resolve')}
                  disabled={acting}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-green-700/50 bg-green-950/30 text-green-300 hover:bg-green-900/40 transition-colors disabled:opacity-50"
                >
                  {acting ? '\u2026' : 'Resolve'}
                </button>
              )}

              {incident.drilldown_href && (
                <Link
                  href={withReturn(incident.drilldown_href)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-arc-border-2 bg-arc-bg-3 text-arc-text-2 hover:text-arc-gold-1 hover:border-arc-gold-1/40 transition-colors"
                >
                  View jobs drilldown {'\u2192'}
                </Link>
              )}

              <Link
                href={`/efos-print?job=${encodeURIComponent(incident.job_id)}`}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-arc-border-2 bg-arc-bg-3 text-arc-text-2 hover:text-arc-gold-1 hover:border-arc-gold-1/40 transition-colors"
              >
                Job dashboard {'\u2192'}
              </Link>
            </div>
          </div>

          {/* Fields grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <Field label="Job ID" value={incident.job_id} mono />
            <Field label="Attestation" value={incident.attestation_id ?? '\u2014'} mono />
            <Field label="Manifest" value={incident.manifest_id ?? '\u2014'} mono />
            <Field label="Chain / Network" value={`${incident.chain ?? '\u2014'} / ${incident.network ?? '\u2014'}`} />
            <Field label="First Detected" value={fmtTime(incident.first_detected_at)} mono />
            <Field label="Last Detected" value={fmtTime(incident.last_detected_at)} mono />
            <Field label="Detection Count" value={String(incident.detected_count)} mono />
            <Field label="Ready Finalized" value={fmtTime(incident.ready_finalized_at)} mono />
            <Field label="Ready Age" value={fmtAge(incident.ready_age_hours)} mono />
            <Field
              label="Acknowledged"
              value={incident.acknowledged_at
                ? `${fmtTime(incident.acknowledged_at)} by ${incident.acknowledged_by ?? '\u2014'}`
                : '\u2014'}
              mono
            />
            <Field
              label="Resolved"
              value={incident.resolved_at
                ? `${fmtTime(incident.resolved_at)} by ${incident.resolved_by ?? '\u2014'}`
                : '\u2014'}
              mono
            />
            <Field label="Created" value={fmtTime(incident.created_at)} mono />
          </div>

          {/* Details JSON */}
          <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Details</h3>
            <pre className="text-xs font-mono text-arc-text-2 bg-arc-bg-1 border border-arc-border-1 rounded-lg p-4 overflow-x-auto whitespace-pre-wrap break-words leading-relaxed">
              {JSON.stringify(incident.details ?? {}, null, 2)}
            </pre>
          </div>

          {/* ── Attestation Event Chain ─────────────────────── */}
          <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5">
            <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
              <div className="flex items-center gap-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">
                  Event Chain
                </h3>
                {chainSummary && (
                  chainSummary.chain_ok ? (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-semibold uppercase border bg-green-900/40 border-green-700/50 text-green-300">
                      Chain OK
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-semibold uppercase border bg-red-900/40 border-red-700/50 text-red-300">
                      Chain Broken
                    </span>
                  )
                )}
              </div>
              <button
                onClick={() => loadChain()}
                disabled={chainLoading}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-arc-border-2 bg-arc-bg-3 text-arc-text-2 hover:text-arc-text-1 transition-colors disabled:opacity-50"
              >
                {chainLoading ? 'Verifying\u2026' : 'Re-verify'}
              </button>
            </div>

            {chainError && (
              <div className="rounded-lg border border-red-700/50 bg-red-950/20 px-4 py-3 text-sm text-red-300 mb-4">
                {chainError}
              </div>
            )}

            {chainLoading && !chainSummary && (
              <div className="text-center text-arc-text-3 py-6 text-sm">Verifying chain{'\u2026'}</div>
            )}

            {chainSummary && (
              <>
                {/* Summary row */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
                  <div className="rounded-lg border border-arc-border-1 bg-arc-bg-1 p-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Events</div>
                    <div className="text-sm font-mono text-arc-text-1">{chainSummary.count}</div>
                  </div>
                  <div className="rounded-lg border border-arc-border-1 bg-arc-bg-1 p-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Status</div>
                    <div className={`text-sm font-semibold ${chainSummary.chain_ok ? 'text-green-400' : 'text-red-400'}`}>
                      {chainSummary.chain_ok ? 'Valid' : 'Broken'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-arc-border-1 bg-arc-bg-1 p-2.5 col-span-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-0.5">Tail Hash</div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-arc-text-2 truncate">
                        {chainSummary.tail_event_hash
                          ? `${chainSummary.tail_event_hash.slice(0, 16)}\u2026${chainSummary.tail_event_hash.slice(-8)}`
                          : '\u2014'}
                      </span>
                      {chainSummary.tail_event_hash && (
                        <CopyButton text={chainSummary.tail_event_hash} />
                      )}
                    </div>
                  </div>
                </div>

                {/* Events table */}
                {chainEvents.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-arc-border-1">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="border-b border-arc-border-1 bg-arc-bg-1">
                          <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Time</th>
                          <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Kind</th>
                          <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Severity</th>
                          <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Valid</th>
                          <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Event Hash</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-arc-border-1">
                        {chainEvents.map((ev) => {
                          const tierMap: Record<string, { label: string; cls: string }> = {
                            severe:   { label: 'Severe',   cls: 'bg-red-900/60 text-red-300 border-red-700/50' },
                            critical: { label: 'Critical', cls: 'bg-orange-900/60 text-orange-300 border-orange-700/50' },
                            warning:  { label: 'Warning',  cls: 'bg-yellow-900/60 text-yellow-300 border-yellow-700/50' },
                          };
                          const tier = tierMap[ev.severity] ?? { label: ev.severity, cls: 'bg-arc-bg-3 text-arc-text-2 border-arc-border-1' };

                          // Build deterministic failure summary
                          const failParts: string[] = [];
                          if (!ev.valid) {
                            if (!ev.payload_json_ok) failParts.push('payload invalid');
                            if (ev.payload_json_ok && !ev.schema_ok) failParts.push(`schema: ${ev.schema_errors?.[0] ?? 'invalid'}`);
                            if (ev.payload_json_ok && !ev.xref_ok) failParts.push(`xref: ${ev.xref_errors?.[0] ?? 'mismatch'}`);
                            if (!ev.prev_hash_ok) failParts.push('prev_hash mismatch');
                            if (!ev.event_hash_ok) failParts.push('event_hash mismatch');
                          }
                          const failReason = failParts.join('; ');

                          // Collect all detailed errors for expandable view
                          const hasDetailedErrors =
                            !ev.valid && ((ev.schema_errors?.length ?? 0) > 0 || (ev.xref_errors?.length ?? 0) > 0);

                          return (
                            <tr key={ev.event_id} className="hover:bg-arc-bg-3/50 transition-colors align-top">
                              <td className="px-3 py-2 text-xs font-mono text-arc-text-2 whitespace-nowrap">
                                {fmtTime(ev.created_at)}
                              </td>
                              <td className="px-3 py-2 text-xs font-mono text-arc-text-2 whitespace-nowrap">
                                {ev.kind}
                              </td>
                              <td className="px-3 py-2">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${tier.cls}`}>
                                  {tier.label}
                                </span>
                              </td>
                              <td className="px-3 py-2">
                                {ev.valid ? (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border bg-green-900/40 text-green-300 border-green-700/50">
                                    Pass
                                  </span>
                                ) : (
                                  <div>
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border bg-red-900/40 text-red-300 border-red-700/50" title={failReason}>
                                      Fail
                                    </span>
                                    {/* Inline failure summary */}
                                    <div className="mt-1.5 text-[11px] text-red-300/85 leading-snug">
                                      {!ev.payload_json_ok && <span>payload_json invalid; </span>}
                                      {ev.payload_json_ok && !ev.schema_ok && (
                                        <span>schema: {ev.schema_errors?.[0] ?? 'invalid'}; </span>
                                      )}
                                      {ev.payload_json_ok && !ev.xref_ok && (
                                        <span>xref: {ev.xref_errors?.[0] ?? 'mismatch'}; </span>
                                      )}
                                      {!ev.prev_hash_ok && <span>prev_hash mismatch; </span>}
                                      {!ev.event_hash_ok && <span>event_hash mismatch; </span>}
                                    </div>
                                    {/* Expandable detailed errors */}
                                    {hasDetailedErrors && (
                                      <details className="mt-2">
                                        <summary className="text-[11px] text-arc-text-3 cursor-pointer hover:text-arc-text-2 transition-colors">
                                          Show all errors
                                        </summary>
                                        <pre className="mt-2 p-2.5 rounded-lg border border-arc-border-1 bg-arc-bg-1 text-[11px] font-mono text-arc-text-2 whitespace-pre-wrap break-words">
{JSON.stringify({
  schema_errors: ev.schema_errors ?? [],
  xref_errors: ev.xref_errors ?? [],
}, null, 2)}
                                        </pre>
                                      </details>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-mono text-arc-text-3 truncate max-w-[180px]" title={ev.event_hash}>
                                    {ev.event_hash.slice(0, 12)}{'\u2026'}
                                  </span>
                                  <CopyButton text={ev.event_hash} />
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {chainEvents.length === 0 && !chainLoading && (
                  <div className="text-center text-arc-text-3 py-4 text-xs">
                    No forensic events recorded for this incident.
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ── Exported wrapper with Suspense (required for useSearchParams) ──

export default function IncidentDetail({ incidentId }: { incidentId: string }) {
  return (
    <Suspense fallback={<div className="text-arc-text-3 text-sm py-8 text-center">Loading incident{'\u2026'}</div>}>
      <IncidentDetailInner incidentId={incidentId} />
    </Suspense>
  );
}
