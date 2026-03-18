'use client';

/**
 * Anchor Job Detail Page
 *
 * Operator-grade lifecycle view for a single efos_anchor_jobs row.
 *
 * URL: /admin/efos/anchors/jobs/:anchor_job_id
 *
 * Actions:
 *   • Refresh         — reload job state
 *   • Verify on-chain — call GET /v1/efos/anchors/jobs/:id/verify-onchain
 *   • Copy calldata   — write calldata_json to clipboard
 *   • Mark failed     — POST /v1/efos/anchors/jobs/:id/fail (manual ops override)
 */

import React, { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';

// ── Types ────────────────────────────────────────────────────────────────────

interface JobDetail {
  ok: boolean;
  job: {
    anchor_job_id: string;
    kind: string;
    chain_id: string;         // API alias for chain_key
    status: string;           // prepared | submitted | confirmed | failed
    commitment_hash: string;  // API alias for commitment_sha256
    tx_hash: string | null;
    explorer_tx_href: string | null;
    calldata_json: string;    // API alias for calldata_hex
    confirmed_at: string | null;
    fail_reason: string | null;
    failure_code: string | null;
    ref_kind: string | null;
    ref_id: string | null;
    bump_count: number;
    submitted_at: string | null;
    verify_checked_at: string | null;
    last_observed_json: Record<string, unknown> | null;
    created_at: string;
    updated_at: string | null;
  };
  expected: {
    merkle_root: string | null;
    commitment_hash: string | null;
    config_hash: string | null;
    leaf_count: number | null;
  } | null;
  context: Record<string, unknown> | null;
}

// ── Page ─────────────────────────────────────────────────────────────────────

export default function AnchorJobDetailPage() {
  const params = useParams<{ anchor_job_id: string }>();
  const id = params.anchor_job_id;
  const [data, setData] = useState<JobDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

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

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  }

  const load = useCallback(async () => {
    setErr(null);
    try {
      const res = await fetch(
        `/v1/efos/anchors/jobs/${encodeURIComponent(id)}`,
        { cache: 'no-store' },
      );
      const json = await res.json();
      if (!json?.ok) {
        setErr(json?.error?.message ?? 'Failed to load');
        setData(null);
        return;
      }
      setData(json);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Network error');
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // ── Actions ───────────────────────────────────────────────────────────────

  async function verifyOnchain() {
    setBusy(true);
    try {
      const res = await fetch(
        `/v1/efos/anchors/jobs/${encodeURIComponent(id)}/verify-onchain`,
        { cache: 'no-store' },
      );
      const json = await res.json();
      if (json?.ok || json?.reason === 'already_confirmed') {
        showToast('Confirmed on-chain ✓');
      } else {
        showToast(`Verify result: ${json?.reason ?? 'unknown'}`);
      }
      await load();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Verify failed');
    } finally {
      setBusy(false);
    }
  }

  async function copyCalldata() {
    const calldata = data?.job?.calldata_json;
    if (!calldata) return;
    try {
      await navigator.clipboard.writeText(calldata);
      showToast('Calldata copied to clipboard');
    } catch {
      showToast('Copy failed — check browser permissions');
    }
  }

  async function markFailed() {
    const reason = window.prompt('Reason for failing this anchor job (min 3 chars):');
    if (!reason || reason.trim().length < 3) return;
    setBusy(true);
    try {
      const res = await fetch(
        `/v1/efos/anchors/jobs/${encodeURIComponent(id)}/fail`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ reason: reason.trim() }),
        },
      );
      const json = await res.json();
      if (!json?.ok) throw new Error(json?.error?.message ?? 'Fail request failed');
      showToast('Job marked as failed');
      await load();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Mark failed request failed');
    } finally {
      setBusy(false);
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  if (err && !data) {
    return (
      <div style={{ padding: 24 }}>
        <div style={errBox()}>Error: {err}</div>
        <button onClick={load} style={{ ...btn(), marginTop: 12 }}>Retry</button>
      </div>
    );
  }

  if (!data) {
    return <div style={{ padding: 24, opacity: 0.7 }}>Loading…</div>;
  }

  const j = data.job;
  const exp = data.expected;
  const ctx = data.context;

  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 900 }}>Anchor Job</div>
          <div style={{ fontFamily: 'monospace', fontSize: 12, opacity: 0.75, marginTop: 4 }}>
            {j.anchor_job_id}
          </div>
          <div style={{ marginTop: 6 }}>
            <StatusBadge status={j.status} />
            {j.kind && (
              <span style={{ marginLeft: 8, fontSize: 11, opacity: 0.6 }}>{j.kind}</span>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignSelf: 'flex-start' }}>
          <button disabled={busy} onClick={load} style={btn()}>
            Refresh
          </button>
          {role !== 'viewer' && (
            <button
              disabled={busy || !j.tx_hash}
              onClick={verifyOnchain}
              style={btn()}
              title="Fetch receipt and validate Anchored() event"
            >
              {busy ? 'Working…' : 'Verify on-chain'}
            </button>
          )}
          {role !== 'viewer' && (
            <button disabled={busy} onClick={copyCalldata} style={btn()} title="Copy unsigned calldata hex to clipboard">
              Copy calldata
            </button>
          )}
          {role === 'admin' && (
            <button
              disabled={busy || j.status === 'confirmed'}
              onClick={markFailed}
              style={j.status === 'confirmed' ? { ...btnDanger(), opacity: 0.4, cursor: 'not-allowed' } : btnDanger()}
              title="Manual ops override — mark this job as permanently failed"
            >
              Mark failed
            </button>
          )}
        </div>
      </div>

      {toast && <div style={toastBox()}>{toast}</div>}
      {err && <div style={errBox()}>Error: {err}</div>}

      {/* ── Status card ────────────────────────────────────────────────── */}
      <Card title="Status">
        <KV k="Status" v={j.status} />
        <KV k="Chain" v={j.chain_id} />
        <KV k="Tx hash" v={j.tx_hash ?? '—'} mono />
        <KV k="Submitted" v={j.submitted_at ? relTime(j.submitted_at) : '—'} />
        <KV k="Confirmed" v={j.confirmed_at ? relTime(j.confirmed_at) : '—'} />
        <KV k="Fail reason" v={j.fail_reason ?? '—'} />
        <KV k="Failure code" v={j.failure_code ?? '—'} />
        <KV k="Fee bumps" v={String(j.bump_count)} />
        {j.explorer_tx_href && (
          <div style={{ marginTop: 10 }}>
            <a
              href={j.explorer_tx_href}
              target="_blank"
              rel="noreferrer"
              style={{ fontSize: 13, color: '#4499ff', textDecoration: 'underline' }}
            >
              Open in explorer ↗
            </a>
          </div>
        )}
      </Card>

      {/* ── Expected commitment ────────────────────────────────────────── */}
      <Card title="Expected commitment">
        <KV k="Merkle root" v={exp?.merkle_root ?? '—'} mono />
        <KV k="Commitment hash" v={j.commitment_hash ?? '—'} mono />
        <KV k="Config hash" v={exp?.config_hash ?? '—'} mono />
        <KV k="Leaf count" v={String(exp?.leaf_count ?? '—')} />
      </Card>

      {/* ── Context ────────────────────────────────────────────────────── */}
      {ctx && (
        <Card title={ctx.kind === 'critical_mismatch_anchor' ? 'Mismatch anchor context' : 'Batch context'}>
          {ctx.kind === 'critical_mismatch_anchor' ? (
            <>
              <KV k="Recommendation" v={String(ctx.recommendation_id ?? '—')} />
              <KV k="Attestation" v={String(ctx.attestation_id ?? '—')} />
              <KV k="Incident" v={String(ctx.incident_id ?? '—')} />
              <KV k="Ops ledger seq" v={String(ctx.ops_ledger_seq ?? '—')} />
              <KV k="Ops ledger hash" v={String(ctx.ops_ledger_head_hash ?? '—')} mono />
              {ctx.incident_href && (
                <div style={{ marginTop: 8 }}>
                  <a
                    href={String(ctx.incident_href)}
                    style={{ fontSize: 12, color: '#4499ff', textDecoration: 'underline' }}
                  >
                    View incident ↗
                  </a>
                </div>
              )}
            </>
          ) : (
            <>
              <KV k="Batch ID" v={String(ctx.batch_id ?? '—')} />
              <KV k="Event count" v={String(ctx.event_count ?? '—')} />
              <KV k="Batch created" v={ctx.batch_created_at ? relTime(String(ctx.batch_created_at)) : '—'} />
            </>
          )}
        </Card>
      )}

      {/* ── ref link ───────────────────────────────────────────────────── */}
      {j.ref_kind && j.ref_id && (
        <Card title="Reference">
          <KV k="ref_kind" v={j.ref_kind} />
          <KV k="ref_id" v={j.ref_id} mono />
        </Card>
      )}

      {/* ── Last observed (from verify) ────────────────────────────────── */}
      <Card title="Last on-chain verification result">
        {j.verify_checked_at && (
          <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 8 }}>
            Checked {relTime(j.verify_checked_at)}
          </div>
        )}
        <pre style={preStyle()}>
          {JSON.stringify(j.last_observed_json ?? null, null, 2)}
        </pre>
      </Card>

      {/* ── Calldata (unsigned tx payload) ─────────────────────────────── */}
      <Card title="Unsigned tx payload (calldata)">
        <pre style={preStyle()}>
          {j.calldata_json}
        </pre>
      </Card>

    </div>
  );
}

// ── Helper components ─────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, { bg: string; color: string }> = {
    prepared:  { bg: '#1a1a00', color: '#cccc00' },
    submitted: { bg: '#001a2a', color: '#4499ff' },
    confirmed: { bg: '#001a00', color: '#44cc44' },
    failed:    { bg: '#1a0000', color: '#cc4444' },
  };
  const c = colors[status] ?? { bg: '#111', color: '#888' };
  return (
    <span style={{
      display: 'inline-block',
      padding: '3px 10px',
      borderRadius: 8,
      fontSize: 11,
      fontWeight: 800,
      background: c.bg,
      color: c.color,
      textTransform: 'uppercase' as const,
      letterSpacing: 1,
    }}>
      {status}
    </span>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ border: '1px solid #222', borderRadius: 16, padding: 16, background: '#0b0b0b' }}>
      <div style={{ fontWeight: 900, fontSize: 14, marginBottom: 12, opacity: 0.9 }}>{title}</div>
      {children}
    </div>
  );
}

function KV({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div style={{ display: 'flex', gap: 12, marginBottom: 8, alignItems: 'flex-start' }}>
      <div style={{ width: 160, flexShrink: 0, opacity: 0.65, fontSize: 12 }}>{k}</div>
      <div style={{
        fontSize: 12,
        fontFamily: mono ? 'monospace' : 'inherit',
        wordBreak: 'break-all' as const,
        color: '#ddd',
      }}>
        {v}
      </div>
    </div>
  );
}

// ── Style helpers ─────────────────────────────────────────────────────────────

function btn(): React.CSSProperties {
  return {
    padding: '8px 12px',
    borderRadius: 10,
    border: '1px solid #333',
    background: '#111',
    color: '#fff',
    cursor: 'pointer',
    fontWeight: 800,
    fontSize: 12,
  };
}

function btnDanger(): React.CSSProperties {
  return {
    ...btn(),
    border: '1px solid #5a1a1a',
    background: '#1a0f0f',
    color: '#ff8888',
  };
}

function errBox(): React.CSSProperties {
  return {
    padding: 12,
    borderRadius: 12,
    border: '1px solid #333',
    background: '#1a0f0f',
    color: '#ff8888',
    fontSize: 13,
  };
}

function toastBox(): React.CSSProperties {
  return {
    padding: 10,
    borderRadius: 12,
    border: '1px solid #333',
    background: '#0f1a0f',
    fontSize: 12,
    fontWeight: 800,
    color: '#88cc88',
  };
}

function preStyle(): React.CSSProperties {
  return {
    margin: 0,
    padding: 12,
    background: '#0f0f0f',
    border: '1px solid #1a1a1a',
    borderRadius: 10,
    overflow: 'auto' as const,
    fontSize: 12,
    fontFamily: 'monospace',
    color: '#ccc',
    whiteSpace: 'pre-wrap' as const,
    wordBreak: 'break-all' as const,
    maxHeight: 320,
  };
}

function relTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 0) return new Date(iso).toISOString().slice(0, 19).replace('T', ' ');
  if (diff < 60_000) return `${Math.round(diff / 1000)}s ago`;
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${(diff / 3_600_000).toFixed(1)}h ago`;
  return `${Math.round(diff / 86_400_000)}d ago (${new Date(iso).toISOString().slice(0, 10)})`;
}
