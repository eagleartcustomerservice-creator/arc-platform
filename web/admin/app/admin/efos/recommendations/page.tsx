'use client';

import React, { useEffect, useState, useCallback, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { apiFetch, ApiError } from '../../../../lib/api';

// ── Types ────────────────────────────────────────────────────────

interface RecRow {
  recommendation_id: string;
  kind: string;
  status: string;
  severity: string;
  confidence: number;
  title: string;
  summary: string;
  source: string;
  model_name: string | null;
  dedupe_key: string | null;
  has_proposed_change: boolean;
  created_at: string;
  updated_at: string;
  // Latest attestation snapshot (null when none exist yet)
  latest_attestation_id: string | null;
  latest_payload_sha256: string | null;
  latest_attested_at: string | null;
  // Latest verification (null when never verified)
  latest_verify_matches: boolean | null;  // true=pass, false=mismatch, null=unverified
  latest_verified_at: string | null;
  latest_mismatch_incident_id: string | null;
  // Latest critical anchor job (null when no mismatch has been anchored yet)
  anchor_job_id: string | null;
  anchor_job_status: string | null;     // prepared|submitted|confirmed|failed
  anchor_chain_id: string | null;
  anchor_commitment_hash: string | null;
  anchor_tx_hash: string | null;
  anchor_calldata_json: string | null;  // non-null only when status=prepared
  anchor_tx_href: string | null;        // explorer deep-link (null when no tx or no template)
}

interface RecDetail extends RecRow {
  recommendation_json: string;
  evidence_json: string;
  recommendation_obj: Record<string, unknown> | null;
  evidence_obj: Record<string, unknown> | null;
}

// ── Module-level helpers (no React deps) ───────────────────────

/** Queue-based concurrency limiter. Guarantees at most `concurrency` promises
 *  running simultaneously; extras wait in a FIFO queue. */
function pLimit(concurrency: number) {
  let active = 0;
  const queue: (() => void)[] = [];

  const next = () => {
    active--;
    const fn = queue.shift();
    if (fn) fn();
  };

  return <T,>(fn: () => Promise<T>) =>
    new Promise<T>((resolve, reject) => {
      const run = () => {
        active++;
        fn().then(resolve, reject).finally(next);
      };
      if (active < concurrency) run();
      else queue.push(run);
    });
}

/** Session-scoped verify cache: payload_sha256 → 'ok'|'bad'|'err'.
 *  Keyed by payload hash so the same attestation is never re-fetched
 *  across page navigations within the same browser session. */
function rkCacheKey(payloadSha: string) {
  return `efos:rec_attest_verify:${payloadSha}`;
}
function cacheGet(payloadSha: string): 'ok' | 'bad' | 'err' | null {
  try {
    const v = sessionStorage.getItem(rkCacheKey(payloadSha));
    return v === 'ok' || v === 'bad' || v === 'err' ? v : null;
  } catch { return null; }
}
function cacheSet(payloadSha: string, state: 'ok' | 'bad' | 'err') {
  try { sessionStorage.setItem(rkCacheKey(payloadSha), state); } catch { /* quota */ }
}

// ── Inner page (useSearchParams requires Suspense) ───────────────

function RecommendationsInner() {
  const sp = useSearchParams();
  const router = useRouter();

  const statusFilter = sp.get('status') ?? 'open';
  const kindFilter = sp.get('kind') ?? '';
  const actionableOnly = (sp.get('actionable_only') ?? 'false') === 'true';

  function toggleActionableOnly() {
    setParam('actionable_only', actionableOnly ? 'false' : 'true');
  }

  const [rows, setRows] = useState<RecRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Detail modal
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detail, setDetail] = useState<RecDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Busy states
  const [busyId, setBusyId] = useState<string | null>(null);

  // Counts
  const [counts, setCounts] = useState<{ open_total: number; open_actionable: number; open_runbook: number } | null>(null);

  // RBAC: load effective role from /v1/auth/me
  const [role, setRole] = useState<'viewer' | 'operator' | 'admin'>('viewer');
  useEffect(() => {
    fetch('/v1/auth/me', { cache: 'no-store' })
      .then(r => r.json())
      .then((json: any) => {
        const roles: string[] = json?.actor?.roles ?? [];
        setRole(roles.includes('admin') ? 'admin' : roles.includes('operator') ? 'operator' : 'viewer');
      })
      .catch(() => setRole('viewer'));
  }, []);

  function setParam(k: string, v: string) {
    const u = new URL(window.location.href);
    if (v) u.searchParams.set(k, v);
    else u.searchParams.delete(k);
    router.push(u.pathname + '?' + u.searchParams.toString());
  }

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  }

  // ── Load list ─────────────────────────────────────────────────
  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const qs = new URLSearchParams();
      qs.set('status', statusFilter);
      if (kindFilter) qs.set('kind', kindFilter);
      if (actionableOnly) qs.set('actionable_only', 'true');
      qs.set('limit', '100');

      const data = await apiFetch<{ rows: RecRow[] }>(
        `/v1/efos/recommendations?${qs}`,
      );
      setRows(data.rows ?? []);
    } catch (e: unknown) {
      setErr(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Network error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, kindFilter, actionableOnly]);

  const loadCounts = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ status: statusFilter });
      if (kindFilter) qs.set('kind', kindFilter);
      const data = await apiFetch<{
        open_total: number; open_actionable: number; open_runbook: number;
      }>(`/v1/efos/recommendations/counts?${qs}`);
      setCounts({
        open_total: Number(data.open_total ?? 0),
        open_actionable: Number(data.open_actionable ?? 0),
        open_runbook: Number(data.open_runbook ?? 0),
      });
    } catch {
      setCounts(null);
    }
  }, [statusFilter, kindFilter]);

  useEffect(() => { load(); loadCounts(); }, [load, loadCounts]);

  // ── Attestation verification ────────────────────────────────

  const AUTO_VERIFY_CONCURRENCY = 3;

  type VerifyState = { state: 'busy' | 'ok' | 'bad' | 'err'; msg?: string };
  const [verifyMap, setVerifyMap] = useState<Record<string, VerifyState>>({});
  const [verifyAllBusy, setVerifyAllBusy] = useState(false);

  /** Verify a single row's attestation.
   *  1. Short-circuit if payload hash is already in sessionStorage cache.
   *  2. Otherwise fetch the verify endpoint and cache the result (including errors). */
  const verifyAttestation = useCallback(async (r: RecRow) => {
    if (!r.latest_attestation_id || !r.latest_payload_sha256) return;

    // Cache short-circuit
    const cached = cacheGet(r.latest_payload_sha256);
    if (cached) {
      setVerifyMap((prev) => ({
        ...prev,
        [r.recommendation_id]: {
          state: cached,
          msg: cached === 'ok' ? 'Verified' : cached === 'bad' ? 'Mismatch' : 'Error (cached)',
        },
      }));
      return;
    }

    setVerifyMap((prev) => ({ ...prev, [r.recommendation_id]: { state: 'busy' } }));

    try {
      const data = await apiFetch<{ matches: boolean }>(
        `/v1/efos/recommendations/${encodeURIComponent(r.recommendation_id)}` +
        `/attestations/${encodeURIComponent(r.latest_attestation_id)}/verify`,
      );
      if (data.matches) {
        cacheSet(r.latest_payload_sha256, 'ok');
        setVerifyMap((prev) => ({ ...prev, [r.recommendation_id]: { state: 'ok', msg: 'Verified' } }));
      } else {
        cacheSet(r.latest_payload_sha256, 'bad');
        setVerifyMap((prev) => ({ ...prev, [r.recommendation_id]: { state: 'bad', msg: 'Mismatch' } }));
        console.warn('Attestation mismatch', { recommendation_id: r.recommendation_id });
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Verify failed';
      cacheSet(r.latest_payload_sha256, 'err');
      setVerifyMap((prev) => ({ ...prev, [r.recommendation_id]: { state: 'err', msg } }));
    }
  }, []);


  /** Auto-verify on row load.
   *  - Only runs when statusFilter is 'open' (avoids noise on archived views).
   *  - Skips rows already present in verifyMap (in-flight or done).
   *  - Skips rows whose payload hash is already cached in sessionStorage.
   *  - Rate-limited to AUTO_VERIFY_CONCURRENCY concurrent requests.
   *  - 50ms stagger avoids competing with the initial page-load XHRs.
   *  - Cancellation token prevents state updates after unmount / filter change.
   *
   *  verifyMap intentionally NOT in deps — adding it causes a re-run loop
   *  while verifications are in progress. rows change (new fetch) triggers re-queue. */
  useEffect(() => {
    if (!rows.length) return;
    if (statusFilter !== 'open') return;

    const limit = pLimit(AUTO_VERIFY_CONCURRENCY);

    const targets = rows.filter(
      (r) =>
        !!r.latest_attestation_id &&
        !!r.latest_payload_sha256 &&
        !verifyMap[r.recommendation_id] &&          // skip in-flight / done
        !cacheGet(r.latest_payload_sha256),          // skip cached
    );
    if (!targets.length) return;

    let cancelled = false;

    (async () => {
      await new Promise<void>((res) => setTimeout(res, 50)); // stagger
      if (cancelled) return;
      await Promise.all(
        targets.map((r) =>
          limit(async () => {
            if (cancelled) return;
            await verifyAttestation(r);
          }),
        ),
      );
    })();

    return () => { cancelled = true; };

  }, [rows]); // only rows — see comment above

  /** Clear sessionStorage cache for visible rows. */
  function cacheClearForRows(visibleRows: RecRow[]) {
    try {
      for (const r of visibleRows) {
        if (r.latest_payload_sha256) sessionStorage.removeItem(rkCacheKey(r.latest_payload_sha256));
      }
    } catch { /* ignore */ }
  }

  /** Force re-verify all visible rows via a single POST to the bulk endpoint. */
  async function verifyAllNow() {
    if (!rows.length || verifyAllBusy) return;
    setVerifyAllBusy(true);
    try {
      const targets = rows.filter((r) => !!r.latest_attestation_id && !!r.latest_payload_sha256);
      if (!targets.length) return;

      // Clear cache so this is a forced re-verify.
      cacheClearForRows(targets);

      // Optimistically mark all targets busy in one state update.
      setVerifyMap((prev) => {
        const next = { ...prev };
        for (const r of targets) next[r.recommendation_id] = { state: 'busy' };
        return next;
      });

      type BulkResult = {
        recommendation_id: string;
        ok: boolean;
        matches?: boolean;
        error?: { message: string };
      };

      const data = await apiFetch<{ results: BulkResult[] }>(
        '/v1/efos/recommendations/attestations/verify-bulk',
        {
          method: 'POST',
          body: JSON.stringify({
            items: targets.map((r) => ({
              recommendation_id: r.recommendation_id,
              attestation_id:    r.latest_attestation_id!,
            })),
          }),
        },
      );

      // Apply all results in a single state update.
      setVerifyMap((prev) => {
        const next = { ...prev };
        for (const res of data.results) {
          const row = targets.find((x) => x.recommendation_id === res.recommendation_id);
          const payloadSha = row?.latest_payload_sha256 ?? null;
          if (res.ok && res.matches) {
            if (payloadSha) cacheSet(payloadSha, 'ok');
            next[res.recommendation_id] = { state: 'ok', msg: 'Verified' };
          } else if (res.ok && res.matches === false) {
            if (payloadSha) cacheSet(payloadSha, 'bad');
            next[res.recommendation_id] = { state: 'bad', msg: 'Mismatch' };
            console.warn('[verifyAllNow] attestation mismatch', res);
          } else {
            if (payloadSha) cacheSet(payloadSha, 'err');
            next[res.recommendation_id] = { state: 'err', msg: res.error?.message ?? 'Error' };
          }
        }
        return next;
      });
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Bulk verify failed';
      setErr(msg);
    } finally {
      setVerifyAllBusy(false);
    }
  }

  // ── Load detail ───────────────────────────────────────────────
  async function openDetail(id: string) {
    setDetailId(id);
    setDetailLoading(true);
    setDetail(null);
    try {
      const data = await apiFetch<{ recommendation: RecDetail }>(
        `/v1/efos/recommendations/${encodeURIComponent(id)}`,
      );
      setDetail(data.recommendation ?? null);
    } catch (e: unknown) {
      setErr(e instanceof ApiError ? e.message : 'Failed to load detail');
    } finally {
      setDetailLoading(false);
    }
  }

  function closeDetail() {
    if (busyId) return;
    setDetailId(null);
    setDetail(null);
  }

  // ── Actions: dismiss / accept ─────────────────────────────────
  async function doAction(id: string, action: 'dismiss' | 'accept') {
    setBusyId(id);
    setErr(null);
    try {
      await apiFetch(
        `/v1/efos/recommendations/${encodeURIComponent(id)}/${action}`,
        { method: 'POST' },
      );
      showToast(`Recommendation ${action === 'dismiss' ? 'dismissed' : 'accepted'}`);
      closeDetail();
      await load();
    } catch (e: unknown) {
      setErr(e instanceof ApiError ? e.message : `${action} failed`);
    } finally {
      setBusyId(null);
    }
  }

  // ── Create CR from recommendation ─────────────────────────────
  async function createCRFromRec(id: string) {
    setBusyId(id);
    setErr(null);
    try {
      // 1) Fetch full recommendation detail
      const detRes = await apiFetch<{ recommendation: RecDetail }>(
        `/v1/efos/recommendations/${encodeURIComponent(id)}`,
      );
      const rec = detRes.recommendation;
      const recObj = rec?.recommendation_obj
        ?? (rec?.recommendation_json ? JSON.parse(rec.recommendation_json) : null);

      const proposed_change = recObj?.proposed_change;
      if (!proposed_change) {
        throw new Error('Recommendation has no recommendation_json.proposed_change. Cannot create CR.');
      }

      // 2) Ensure guardrails exist (defense in depth; server gate will enforce too)
      if (!proposed_change.guardrails) {
        proposed_change.guardrails = {
          allowed_paths_prefixes: ['/color', '/screening', '/transport', '/ops'],
          deny_paths: ['/secrets', '/keys', '/auth'],
          requires_operator_confirm: true,
        };
      }

      // 3) Create CR using the proposed_change verbatim
      const crRes = await apiFetch<{
        change_request_id: string;
        proposed_change_hash: string;
      }>('/v1/efos/change-requests', {
        method: 'POST',
        body: JSON.stringify({
          recommendation_id: id,
          kind: proposed_change.kind ?? 'policy_bundle_update',
          title: rec?.title ? `CR: ${rec.title}` : 'Change Request from Recommendation',
          rationale: rec?.summary ?? 'Created from recommendation.',
          proposed_by: 'user:admin',
          proposed_change,
        }),
      });

      showToast(`CR created: ${crRes.change_request_id.slice(0, 12)}...`);
      router.push(`/admin/efos/change-requests?highlight=${encodeURIComponent(crRes.change_request_id)}`);
    } catch (e: unknown) {
      setErr(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Create CR failed');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div style={{ padding: 24 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: 18 }}>EFOS Recommendations</div>
          <div style={{ fontSize: 12, opacity: 0.8 }}>
            Advisory-first: AI, rules, or operators create structured recommendations. Convert to Change Requests to apply.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button onClick={load} style={btn()} disabled={loading}>
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
          <button
            onClick={verifyAllNow}
            style={btn()}
            disabled={verifyAllBusy || loading}
            title="Clears verify cache for visible rows and re-verifies all attestations (rate-limited)."
          >
            {verifyAllBusy ? 'Verifying\u2026' : 'Verify all now'}
          </button>
          <button
            onClick={() => router.push('/admin/efos/change-requests')}
            style={btnPrimary()}
          >
            View Change Requests
          </button>
        </div>
      </div>

      {/* Filters */}
      <div style={{ marginTop: 14, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <Select
          label="Status"
          value={statusFilter}
          onChange={(v) => setParam('status', v)}
          options={['open', 'accepted', 'dismissed', 'superseded']}
        />
        <Select
          label="Kind"
          value={kindFilter}
          onChange={(v) => setParam('kind', v)}
          options={['', 'incident_triage', 'color_drift', 'transport_tuning', 'screening_tuning', 'governance', 'maintenance']}
          labels={['All', 'Incident Triage', 'Color Drift', 'Transport Tuning', 'Screening Tuning', 'Governance', 'Maintenance']}
        />
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, opacity: 0.9, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={actionableOnly}
            onChange={toggleActionableOnly}
            style={{ accentColor: '#22aa44' }}
          />
          <span>Actionable only</span>
        </label>
      </div>

      {/* Counts chips */}
      {counts && (
        <div style={{ marginTop: 12, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <Chip
            label={`Actionable ${counts.open_actionable}`}
            active={actionableOnly}
            onClick={() => setParam('actionable_only', 'true')}
          />
          <Chip
            label={`Runbook ${counts.open_runbook}`}
            active={!actionableOnly}
            onClick={() => setParam('actionable_only', 'false')}
          />
          <Chip
            label={`Total ${counts.open_total}`}
            active={false}
            onClick={() => setParam('actionable_only', '')}
          />
        </div>
      )}

      {toast ? (
        <div style={{ marginTop: 14, padding: 10, borderRadius: 12, border: '1px solid #333', background: '#0f1a0f', fontSize: 12, fontWeight: 800 }}>
          {toast}
        </div>
      ) : null}
      {err ? <div style={errBox()}>{err}</div> : null}
      {loading && rows.length === 0 ? <div style={{ marginTop: 14, opacity: 0.8 }}>Loading...</div> : null}

      {/* Table */}
      <div style={{ marginTop: 14, border: '1px solid #1f1f1f', borderRadius: 14, overflow: 'hidden', background: '#0f0f0f' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', fontSize: 12, opacity: 0.85 }}>
              <th style={th()}>Severity</th>
              <th style={th()}>Kind</th>
              <th style={th()}>Title</th>
              <th style={th()}>Confidence</th>
              <th style={th()}>Source</th>
              <th style={th()}>Status</th>
              <th style={th()}>Actionable</th>
              <th style={th()}>Attestation</th>
              <th style={th()}>Integrity</th>
              <th style={th()}>Anchor</th>
              <th style={th()}>Created</th>
              <th style={th()}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.recommendation_id} style={{ borderTop: '1px solid #1f1f1f' }}>
                <td style={td()}>
                  <SeverityBadge severity={r.severity} />
                </td>
                <td style={td()}>
                  <KindBadge kind={r.kind} />
                </td>
                <td style={td()}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>{r.title}</div>
                  <div style={{ fontSize: 11, opacity: 0.7, marginTop: 2 }}>
                    {r.summary.length > 100 ? r.summary.slice(0, 100) + '...' : r.summary}
                  </div>
                </td>
                <td style={td()}>
                  <ConfidenceBar value={r.confidence} />
                </td>
                <td style={td()}>
                  <span style={{ fontSize: 11, opacity: 0.8 }}>{r.source}{r.model_name ? ` (${r.model_name})` : ''}</span>
                </td>
                <td style={td()}>
                  <StatusBadge status={r.status} />
                </td>
                <td style={td()}>
                  {r.has_proposed_change
                    ? <Badge tone="good">ACTIONABLE</Badge>
                    : <Badge tone="neutral">RUNBOOK</Badge>}
                </td>
                <td style={td()}>
                  {r.latest_payload_sha256 ? (
                    <>
                      <div style={{ fontFamily: 'monospace', fontSize: 12 }}>
                        {r.latest_payload_sha256.slice(0, 10)}…{r.latest_payload_sha256.slice(-6)}
                      </div>
                      {r.latest_attested_at && (
                        <div style={{ fontSize: 11, opacity: 0.65, marginTop: 2 }}>
                          {relTime(r.latest_attested_at)}
                        </div>
                      )}
                      <div style={{ marginTop: 6, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <button
                          onClick={() => verifyAttestation(r)}
                          style={btnSmall()}
                          disabled={verifyMap[r.recommendation_id]?.state === 'busy'}
                          title="Recompute hashes from stored recommendation_json + evidence_json and compare to attestation"
                        >
                          {verifyMap[r.recommendation_id]?.state === 'busy' ? 'Verifying…' : 'Verify'}
                        </button>
                        {verifyMap[r.recommendation_id]?.state === 'ok' && <Badge tone="good">VERIFIED ✅</Badge>}
                        {verifyMap[r.recommendation_id]?.state === 'bad' && <Badge tone="bad">MISMATCH ❌</Badge>}
                        {verifyMap[r.recommendation_id]?.state === 'err' && (
                          <Badge tone="neutral" title={verifyMap[r.recommendation_id]?.msg}>ERROR</Badge>
                        )}
                      </div>
                    </>
                  ) : (
                    <div style={{ fontSize: 12, opacity: 0.5 }}>—</div>
                  )}
                </td>
                <td style={td()}>
                  {r.latest_verify_matches === true && (
                    <Badge tone="good">VERIFIED</Badge>
                  )}
                  {r.latest_verify_matches === false && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <Badge tone="bad">MISMATCH</Badge>
                      {r.latest_mismatch_incident_id && (
                        <a
                          href={`/admin/efos/incidents?highlight=${encodeURIComponent(r.latest_mismatch_incident_id)}`}
                          style={{ fontSize: 11, color: '#cc4444', textDecoration: 'underline', cursor: 'pointer' }}
                          title={`Incident ${r.latest_mismatch_incident_id}`}
                        >
                          View Incident
                        </a>
                      )}
                    </div>
                  )}
                  {r.latest_verify_matches === null && (
                    <div style={{ fontSize: 12, opacity: 0.4 }}>UNVERIFIED</div>
                  )}
                  {r.latest_verified_at && (
                    <div style={{ fontSize: 10, opacity: 0.5, marginTop: 2 }}>
                      {relTime(r.latest_verified_at)}
                    </div>
                  )}
                </td>
                {/* Anchor column: shows critical anchor job status when a mismatch has been anchored */}
                <td style={td()}>
                  {r.anchor_job_status ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {/* Status badge + chain */}
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        {r.anchor_job_status === 'prepared'  && <Badge tone="warn">ANCHOR READY</Badge>}
                        {r.anchor_job_status === 'submitted' && <Badge tone="neutral">TX PENDING</Badge>}
                        {r.anchor_job_status === 'confirmed' && <Badge tone="good">ON-CHAIN ✓</Badge>}
                        {r.anchor_job_status === 'failed'    && <Badge tone="bad">ANCHOR FAILED</Badge>}
                        {r.anchor_chain_id && (
                          <span style={{ fontSize: 10, opacity: 0.6 }}>{r.anchor_chain_id}</span>
                        )}
                      </div>

                      {/* Actions: only shown when the job is ready to submit */}
                      {r.anchor_job_status === 'prepared' && r.anchor_calldata_json && (
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
                          {role !== 'viewer' && (
                            <button
                              style={btnSmall()}
                              title="Copies the unsigned calldata hex for your external signer workflow."
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(r.anchor_calldata_json!);
                                  showToast('Calldata copied');
                                } catch {
                                  showToast('Copy failed — check browser permissions');
                                }
                              }}
                            >
                              Copy calldata
                            </button>
                          )}
                          {role === 'admin' && (
                            <MarkSubmittedButton
                              anchor_job_id={r.anchor_job_id!}
                              onDone={() => { load(); loadCounts(); }}
                            />
                          )}
                        </div>
                      )}

                      {/* Verify on-chain: shown when submitted and tx_hash is present */}
                      {r.anchor_job_status === 'submitted' && r.anchor_job_id && role !== 'viewer' && (
                        <div style={{ marginTop: 4 }}>
                          <VerifyOnchainButton
                            anchor_job_id={r.anchor_job_id}
                            onDone={() => { load(); loadCounts(); }}
                          />
                        </div>
                      )}

                      {/* tx_hash preview + explorer deep-link */}
                      {r.anchor_tx_hash && (
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginTop: 2 }}>
                          <span style={{ fontFamily: 'monospace', fontSize: 11, opacity: 0.75 }}>
                            {r.anchor_tx_hash.slice(0, 10)}…{r.anchor_tx_hash.slice(-6)}
                          </span>
                          {r.anchor_tx_href && (
                            <a
                              href={r.anchor_tx_href}
                              target="_blank"
                              rel="noreferrer"
                              style={{ fontSize: 11, color: '#4499ff', textDecoration: 'underline', cursor: 'pointer' }}
                              title="View transaction on block explorer"
                            >
                              Explorer ↗
                            </a>
                          )}
                        </div>
                      )}

                      {/* Deep-link to anchor job detail page */}
                      {r.anchor_job_id && (
                        <div style={{ marginTop: 4 }}>
                          <a
                            href={`/admin/efos/anchors/jobs/${encodeURIComponent(r.anchor_job_id)}`}
                            style={{ fontSize: 11, color: '#888', textDecoration: 'underline', cursor: 'pointer' }}
                            title="Open anchor job detail page"
                          >
                            Job details →
                          </a>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div style={{ fontSize: 12, opacity: 0.35 }}>—</div>
                  )}
                </td>
                <td style={td()}>
                  <span style={{ fontSize: 11, opacity: 0.7 }}>{relTime(r.created_at)}</span>
                </td>
                <td style={td()}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button onClick={() => openDetail(r.recommendation_id)} style={btnSmall()}>
                      Detail
                    </button>
                    {r.status === 'open' && role === 'admin' && (
                      <button
                        onClick={() => createCRFromRec(r.recommendation_id)}
                        disabled={busyId === r.recommendation_id || !r.has_proposed_change}
                        style={{
                          ...btnPrimarySm(),
                          opacity: r.has_proposed_change ? 1 : 0.45,
                          cursor: r.has_proposed_change ? 'pointer' : 'not-allowed',
                        }}
                        title={r.has_proposed_change
                          ? 'Create Change Request from proposed_change'
                          : 'No proposed_change in recommendation_json'}
                      >
                        {busyId === r.recommendation_id ? '...' : 'Create CR'}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 ? (
              <tr>
                <td colSpan={12} style={{ padding: 24, textAlign: 'center', opacity: 0.6, fontSize: 13 }}>
                  No recommendations found for status "{statusFilter}".
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {/* Detail modal */}
      {detailId ? (
        <Modal title="Recommendation Detail" onClose={closeDetail}>
          {detailLoading ? (
            <div style={{ opacity: 0.7 }}>Loading...</div>
          ) : detail ? (
            <div>
              {/* Header badges */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                <SeverityBadge severity={detail.severity} />
                <KindBadge kind={detail.kind} />
                <StatusBadge status={detail.status} />
                <ConfidenceBar value={detail.confidence} />
                {detail.has_proposed_change && (
                  <Badge tone="good">HAS PROPOSED CHANGE</Badge>
                )}
              </div>

              {/* Title + summary */}
              <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 4 }}>{detail.title}</div>
              <div style={{ fontSize: 13, opacity: 0.85, marginBottom: 12 }}>{detail.summary}</div>

              {/* Fields */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                <Field k="ID" v={detail.recommendation_id} mono />
                <Field k="Source" v={`${detail.source}${detail.model_name ? ` / ${detail.model_name}` : ''}`} />
                <Field k="Created" v={detail.created_at} mono />
                <Field k="Updated" v={detail.updated_at} mono />
                {detail.dedupe_key && <Field k="Dedupe Key" v={detail.dedupe_key} mono />}
              </div>

              {/* Recommendation JSON */}
              {detail.recommendation_obj && (
                <Collapsible title="Recommendation Payload" defaultOpen>
                  <pre style={pre()}>{JSON.stringify(detail.recommendation_obj, null, 2)}</pre>
                </Collapsible>
              )}

              {/* Evidence JSON */}
              {detail.evidence_obj && Object.keys(detail.evidence_obj).length > 0 && (
                <Collapsible title="Evidence">
                  <pre style={pre()}>{JSON.stringify(detail.evidence_obj, null, 2)}</pre>
                </Collapsible>
              )}

              {/* Actions */}
              {detail.status === 'open' && role === 'admin' && (
                <div style={{ marginTop: 14, borderTop: '1px solid #1f1f1f', paddingTop: 14, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    onClick={() => doAction(detail.recommendation_id, 'accept')}
                    disabled={!!busyId}
                    style={btnPrimary()}
                  >
                    Accept
                  </button>
                  <button
                    onClick={() => createCRFromRec(detail.recommendation_id)}
                    disabled={!!busyId || !detail.has_proposed_change}
                    style={{
                      ...btnPrimary(),
                      opacity: detail.has_proposed_change ? 1 : 0.45,
                      cursor: detail.has_proposed_change ? 'pointer' : 'not-allowed',
                    }}
                    title={detail.has_proposed_change
                      ? 'Create Change Request from proposed_change'
                      : 'No proposed_change in recommendation_json'}
                  >
                    {busyId === detail.recommendation_id ? 'Creating...' : 'Create CR'}
                  </button>
                  <button
                    onClick={() => doAction(detail.recommendation_id, 'dismiss')}
                    disabled={!!busyId}
                    style={btn()}
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div style={{ opacity: 0.7 }}>Recommendation not found.</div>
          )}
        </Modal>
      ) : null}
    </div>
  );
}

// ── Shell with Suspense ─────────────────────────────────────────

export default function EfosRecommendationsPage() {
  return (
    <Suspense fallback={<div style={{ padding: 24, opacity: 0.7 }}>Loading...</div>}>
      <RecommendationsInner />
    </Suspense>
  );
}

// ── Sub-components ──────────────────────────────────────────────

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div style={overlay()} onMouseDown={onClose}>
      <div style={modal()} onMouseDown={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div style={{ fontWeight: 900 }}>{title}</div>
          <button onClick={onClose} style={btnSmall()}>X</button>
        </div>
        <div style={{ marginTop: 12 }}>{children}</div>
      </div>
    </div>
  );
}

function Field({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div style={{ border: '1px solid #1f1f1f', borderRadius: 12, padding: 10, background: '#0b0b0b' }}>
      <div style={{ fontSize: 11, opacity: 0.65, textTransform: 'uppercase' as const, letterSpacing: 0.5 }}>{k}</div>
      <div style={{ marginTop: 3, fontSize: 12, fontFamily: mono ? 'monospace' : 'inherit', wordBreak: 'break-all' as const }}>{v}</div>
    </div>
  );
}

function Collapsible({ title, defaultOpen, children }: { title: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <div style={{ marginBottom: 12 }}>
      <button
        onClick={() => setOpen(!open)}
        style={{ ...btnSmall(), width: '100%', textAlign: 'left' as const, display: 'flex', justifyContent: 'space-between' }}
      >
        <span>{title}</span>
        <span>{open ? '\u25B2' : '\u25BC'}</span>
      </button>
      {open && <div style={{ marginTop: 6 }}>{children}</div>}
    </div>
  );
}

function Badge({ tone, children, title }: { tone: 'good' | 'bad' | 'warn' | 'neutral'; children: React.ReactNode; title?: string }) {
  const bg = tone === 'good' ? '#0f1a0f' : tone === 'bad' ? '#2a0f0f' : tone === 'warn' ? '#1a1a0f' : '#111';
  return (
    <span title={title} style={{ padding: '2px 10px', borderRadius: 999, border: '1px solid #333', background: bg, fontSize: 11, fontWeight: 800 }}>
      {children}
    </span>
  );
}

function SeverityBadge({ severity }: { severity: string }) {
  const tone = severity === 'critical' ? 'bad' : severity === 'warning' ? 'warn' : 'neutral';
  return <Badge tone={tone}>{severity}</Badge>;
}

function KindBadge({ kind }: { kind: string }) {
  const icons: Record<string, string> = {
    incident_triage: '\uD83D\uDEA8',
    color_drift: '\uD83C\uDFA8',
    transport_tuning: '\uD83D\uDE9A',
    screening_tuning: '\uD83D\uDD0D',
    governance: '\uD83D\uDCDC',
    maintenance: '\uD83D\uDD27',
  };
  return (
    <span style={{ padding: '2px 10px', borderRadius: 999, border: '1px solid #333', background: '#111', fontSize: 11, fontWeight: 700 }}>
      {icons[kind] ?? ''} {kind.replace(/_/g, ' ')}
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  const tone = status === 'accepted' ? 'good' : status === 'dismissed' || status === 'superseded' ? 'neutral' : 'warn';
  return <Badge tone={tone}>{status}</Badge>;
}

function ConfidenceBar({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  const color = pct >= 80 ? '#22aa44' : pct >= 60 ? '#aaaa22' : pct >= 40 ? '#aa8822' : '#aa2222';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <div style={{ width: 48, height: 6, borderRadius: 3, background: '#1f1f1f', overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 3 }} />
      </div>
      <span style={{ fontSize: 11, fontFamily: 'monospace', fontWeight: 700 }}>{pct}%</span>
    </div>
  );
}

function Chip({ label, active, onClick }: { label: string; active?: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '6px 14px',
        borderRadius: 999,
        border: active ? '1px solid #444' : '1px solid #333',
        background: active ? '#1a1a1a' : '#111',
        color: '#fff',
        cursor: 'pointer',
        fontSize: 12,
        fontWeight: 900,
        opacity: active ? 1 : 0.75,
      }}
      title="Click to filter"
    >
      {label}
    </button>
  );
}

function Select({ label, value, onChange, options, labels }: {
  label: string; value: string; onChange: (v: string) => void; options: string[]; labels?: string[];
}) {
  return (
    <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, opacity: 0.9 }}>
      <span style={{ opacity: 0.75 }}>{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ padding: '6px 10px', borderRadius: 10, border: '1px solid #333', background: '#111', color: '#fff' }}
      >
        {options.map((o, i) => (
          <option key={o} value={o}>{labels?.[i] ?? o}</option>
        ))}
      </select>
    </label>
  );
}

// ── Helpers ──────────────────────────────────────────────────────

function relTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60_000) return `${Math.round(diff / 1000)}s ago`;
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${(diff / 3_600_000).toFixed(1)}h ago`;
  return `${Math.round(diff / 86_400_000)}d ago`;
}
// ── MarkSubmittedButton (signed two-step) ─────────────────────────
//
// Two-step commit for anchor submit:
//   1. Prompt for tx_hash
//   2. Create challenge (POST /v1/efos/actions/challenge)
//   3. Prompt admin to type confirmation phrase
//   4. Submit signed (POST /v1/efos/anchors/jobs/:id/submit-signed)
//
// The challenge is nonce-bound, payload-bound, and expires in 5 minutes.
// No script can replay it. The admin must explicitly approve the exact payload.

function MarkSubmittedButton({
  anchor_job_id,
  onDone,
}: {
  anchor_job_id: string;
  onDone: () => void;
}) {
  const [busy, setBusy] = React.useState(false);

  return (
    <button
      style={btnSmall()}
      disabled={busy}
      title="Two-step signed admin action: challenge + typed confirmation."
      onClick={async () => {
        // Step 1: prompt for tx_hash
        const tx_hash = window.prompt('Paste tx_hash (0x + 64 hex chars):');
        if (!tx_hash) return;

        setBusy(true);
        try {
          // Step 2: create challenge
          const chRes = await fetch('/v1/efos/actions/challenge', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              scope: 'anchor.submit',
              ref_kind: 'anchor_job',
              ref_id: anchor_job_id,
              payload: { tx_hash },
            }),
          });
          const chJson = await chRes.json();
          if (!chJson?.ok) throw new Error(chJson?.error?.message ?? 'Challenge failed.');

          const confirmPhrase = chJson.confirm_phrase as string;

          // Step 3: prompt admin to type confirmation phrase
          const confirmTyped = window.prompt(
            `Type exactly: ${confirmPhrase}\n\n` +
            `Anchor job: ${anchor_job_id}\n` +
            `tx_hash: ${tx_hash}\n` +
            `payload_hash: ${(chJson.challenge as any).payload_hash}`,
          );
          if (!confirmTyped) return;

          // Step 4: execute signed submit
          const res = await fetch(
            `/v1/efos/anchors/jobs/${encodeURIComponent(anchor_job_id)}/submit-signed`,
            {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                tx_hash,
                challenge_id: (chJson.challenge as any).challenge_id,
                nonce: (chJson.challenge as any).nonce,
                payload_hash: (chJson.challenge as any).payload_hash,
                confirm_phrase: confirmPhrase,
                confirm_typed: confirmTyped,
              }),
            },
          );
          const json = await res.json();
          if (!json?.ok) throw new Error(json?.error?.message ?? 'Signed submit failed.');
          onDone();
        } catch (e: unknown) {
          alert(e instanceof Error ? e.message : 'Submit failed');
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? 'Submitting\u2026' : 'Mark submitted'}
    </button>
  );
}

// ── VerifyOnchainButton ───────────────────────────────────────────
//
// Calls GET /v1/efos/anchors/jobs/:id/verify-onchain to fetch the tx receipt
// and confirm whether the Anchored event matches the stored commitment.
// Shown in the Anchor column when anchor_job_status === 'submitted'.

function VerifyOnchainButton({
  anchor_job_id,
  onDone,
}: {
  anchor_job_id: string;
  onDone: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<string | null>(null);

  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
      <button
        style={btnSmall()}
        disabled={busy}
        title="Check the transaction receipt on-chain and confirm the Anchored event."
        onClick={async () => {
          setBusy(true);
          setResult(null);
          try {
            const res = await fetch(
              `/v1/efos/anchors/jobs/${encodeURIComponent(anchor_job_id)}/verify-onchain`,
              { method: 'GET' },
            );
            const json = await res.json();
            if (json?.ok) {
              setResult('confirmed');
              onDone();
            } else {
              setResult(json?.reason ?? 'pending');
              // Reload if the job flipped to a terminal state (failed)
              const terminal = json?.anchor_job?.status;
              if (terminal === 'confirmed' || terminal === 'failed') onDone();
            }
          } catch {
            setResult('error');
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Checking…' : 'Verify on-chain'}
      </button>
      {result === 'confirmed'       && <Badge tone="good">CONFIRMED ✓</Badge>}
      {result === 'receipt_not_found' && <Badge tone="neutral">NOT MINED YET</Badge>}
      {result === 'event_not_found'   && <Badge tone="warn">NO EVENT FOUND</Badge>}
      {result === 'commitment_mismatch' && <Badge tone="bad">MISMATCH ❌</Badge>}
      {result === 'tx_failed'         && <Badge tone="bad">TX REVERTED</Badge>}
      {result === 'already_confirmed' && <Badge tone="good">ALREADY CONFIRMED</Badge>}
      {result === 'error'             && <Badge tone="neutral">FETCH ERROR</Badge>}
    </div>
  );
}
// ── Style helpers ───────────────────────────────────────────────

function btn() {
  return { padding: '8px 12px', borderRadius: 10, border: '1px solid #333', background: '#111', color: '#fff', cursor: 'pointer' } as const;
}
function btnPrimary() {
  return { padding: '8px 12px', borderRadius: 10, border: '1px solid #333', background: '#1a1a1a', color: '#fff', cursor: 'pointer', fontWeight: 900 } as const;
}
function btnSmall() {
  return { padding: '6px 10px', borderRadius: 10, border: '1px solid #333', background: '#111', color: '#fff', cursor: 'pointer', fontSize: 12 } as const;
}
function btnPrimarySm() {
  return { padding: '6px 10px', borderRadius: 10, border: '1px solid #444', background: '#1a1a1a', color: '#fff', cursor: 'pointer', fontSize: 12, fontWeight: 800 } as const;
}
function th() { return { padding: 10, borderBottom: '1px solid #1f1f1f' } as const; }
function td() { return { padding: 10, verticalAlign: 'top' as const } as const; }
function errBox() { return { marginTop: 14, padding: 12, borderRadius: 12, border: '1px solid #333', background: '#1a0f0f' } as const; }
function pre() {
  return { margin: 0, padding: 12, borderRadius: 12, border: '1px solid #1f1f1f', background: '#0b0b0b', color: '#fff', fontSize: 12, overflowX: 'auto' as const };
}
function overlay() {
  return { position: 'fixed' as const, inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, zIndex: 50 };
}
function modal() {
  return { width: 'min(980px, 100%)', maxHeight: '85vh', overflow: 'auto' as const, borderRadius: 16, border: '1px solid #2a2a2a', background: '#0f0f0f', padding: 14 };
}
