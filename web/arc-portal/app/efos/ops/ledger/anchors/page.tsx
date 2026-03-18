"use client";

import React, { useEffect, useMemo, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { apiFetch, ApiError } from "../../../../../lib/api";

// ── Types ────────────────────────────────────────────────────────

type Row = {
  batch_id: string;
  chain_id: string;
  network: string;
  cadence: string;
  window_end_at: string;
  created_at: string;

  head_seq: number;
  head_event_hash: string;

  merkle_root: string;
  payload_sha256: string;

  status: "created" | "submitted" | "confirmed" | "failed";
  tx_hash: string | null;

  anchor_integrity_ok?: number; // 0/1

  onchain_verified_ok: number | null; // 0/1/null
  onchain_verified_at: string | null;
};

type DryRunPreview = {
  ok: true;
  dry_run: true;
  batch_preview: {
    batch_id: string;
    head_seq: number;
    head_event_hash: string;
    leaf_hash: string;
    merkle_root: string;
    payload_sha256: string;
    anchor_config_hash: string;
    chain_id: string;
    network: string;
    cadence: string;
    window_end_at: string;
  };
};

// ── Inner page (uses useSearchParams — must be inside Suspense) ──

function OpsLedgerAnchorsInner() {
  const sp = useSearchParams();
  const router = useRouter();

  const chain_id = sp.get("chain_id") ?? "polygon";
  const network = sp.get("network") ?? "mainnet";
  const cadence = sp.get("cadence") ?? "hourly";

  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  // Manual create UX
  const [modalOpen, setModalOpen] = useState(false);
  const [dryRunBusy, setDryRunBusy] = useState(false);
  const [createBusy, setCreateBusy] = useState(false);
  const [preview, setPreview] = useState<DryRunPreview | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // window_end_at input — default to "now", rounded if hourly
  const [windowEndAt, setWindowEndAt] = useState<string>("");

  const defaultWindowEndAt = useMemo(() => {
    const d = new Date();
    if (cadence === "hourly") d.setMinutes(0, 0, 0);
    return d.toISOString();
  }, [cadence]);

  useEffect(() => {
    if (!windowEndAt) setWindowEndAt(defaultWindowEndAt);

  }, [defaultWindowEndAt]);

  function setParam(k: string, v: string) {
    const u = new URL(window.location.href);
    u.searchParams.set(k, v);
    router.push(u.pathname + "?" + u.searchParams.toString());
  }

  function setParamAndResetWindow(k: string, v: string) {
    setParam(k, v);
    setTimeout(() => {
      const d = new Date();
      if ((k === "cadence" ? v : cadence) === "hourly") d.setMinutes(0, 0, 0);
      setWindowEndAt(d.toISOString());
    }, 0);
  }

  async function load() {
    setLoading(true);
    setErr(null);
    try {
      const qs = new URLSearchParams({ chain_id, network, cadence, limit: "25" });
      const data = await apiFetch<{ batches: Row[] }>(
        `/v1/efos/ops/ledger/anchors/batches/latest?${qs.toString()}`
      );
      setRows(data.batches ?? []);
    } catch (e: unknown) {
      setErr(e instanceof ApiError ? e.message : e instanceof Error ? e.message : "Network error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();

  }, [chain_id, network, cadence]);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 1800);
  }

  async function doDryRunPreview() {
    setDryRunBusy(true);
    setPreview(null);
    setErr(null);
    try {
      const data = await apiFetch<DryRunPreview>(`/v1/efos/ops/ledger/anchors/batches`, {
        method: "POST",
        body: JSON.stringify({
          chain_id,
          network,
          cadence,
          window_end_at: windowEndAt || defaultWindowEndAt,
          dry_run: true,
        }),
      });
      setPreview(data);
      setModalOpen(true);
    } catch (e: unknown) {
      setErr(e instanceof ApiError ? e.message : e instanceof Error ? e.message : "Dry-run preview failed");
    } finally {
      setDryRunBusy(false);
    }
  }

  async function doCreateBatch() {
    setCreateBusy(true);
    setErr(null);
    try {
      const data = await apiFetch<{ ok: true; batch_id: string }>(
        `/v1/efos/ops/ledger/anchors/batches`,
        {
          method: "POST",
          body: JSON.stringify({
            chain_id,
            network,
            cadence,
            window_end_at: windowEndAt || defaultWindowEndAt,
            dry_run: false,
          }),
        }
      );
      showToast(`Created batch ${String(data.batch_id).slice(0, 12)}…`);
      setModalOpen(false);
      setPreview(null);
      await load();
    } catch (e: unknown) {
      // no-change condition: loud but not fatal to UI
      if (e instanceof ApiError && e.code === "ops.anchor.no_changes") {
        showToast("No changes since last anchor.");
        setModalOpen(false);
        return;
      }
      setErr(e instanceof ApiError ? e.message : e instanceof Error ? e.message : "Create batch failed");
    } finally {
      setCreateBusy(false);
    }
  }

  function closeModal() {
    if (createBusy) return;
    setModalOpen(false);
  }

  return (
    <div style={{ padding: 24 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: 18 }}>Ops Ledger Anchors</div>
          <div style={{ fontSize: 12, opacity: 0.8 }}>
            Anchors the global ops ledger head hash on-chain (event-based commitment).
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button onClick={load} style={btn()} disabled={loading}>Refresh</button>
          <button onClick={doDryRunPreview} style={btnPrimary()} disabled={dryRunBusy}>
            {dryRunBusy ? "Preparing…" : "Create (manual)"}
          </button>
        </div>
      </div>

      <div style={{ marginTop: 14, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <Select label="Chain" value={chain_id} onChange={(v) => setParamAndResetWindow("chain_id", v)} options={["polygon", "ethereum", "base", "arbitrum"]} />
        <Select label="Network" value={network} onChange={(v) => setParamAndResetWindow("network", v)} options={["mainnet", "testnet"]} />
        <Select label="Cadence" value={cadence} onChange={(v) => setParamAndResetWindow("cadence", v)} options={["hourly", "daily", "manual"]} />

        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, opacity: 0.9 }}>
          <span style={{ opacity: 0.75 }}>Window end</span>
          <input
            value={windowEndAt}
            onChange={(e) => setWindowEndAt(e.target.value)}
            placeholder={defaultWindowEndAt}
            style={{
              padding: "6px 10px",
              borderRadius: 10,
              border: "1px solid #333",
              background: "#111",
              color: "#fff",
              fontFamily: "monospace",
              minWidth: 320,
            }}
          />
          <button onClick={() => setWindowEndAt(defaultWindowEndAt)} style={btnSmall()} title="Reset to recommended value">
            Reset
          </button>
        </label>
      </div>

      {toast ? (
        <div style={{ marginTop: 14, padding: 10, borderRadius: 12, border: "1px solid #333", background: "#0f1a0f", fontSize: 12, fontWeight: 800 }}>
          {toast}
        </div>
      ) : null}

      {err ? <div style={errBox()}>{err}</div> : null}
      {loading ? <div style={{ marginTop: 14, opacity: 0.8 }}>Loading…</div> : null}

      <div style={{ marginTop: 14, border: "1px solid #1f1f1f", borderRadius: 14, overflow: "hidden", background: "#0f0f0f" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ textAlign: "left", fontSize: 12, opacity: 0.85 }}>
              <th style={th()}>Window end</th>
              <th style={th()}>Status</th>
              <th style={th()}>Integrity</th>
              <th style={th()}>On-chain</th>
              <th style={th()}>Head</th>
              <th style={th()}>Tx</th>
              <th style={th()}>Open</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.batch_id} style={{ borderTop: "1px solid #1f1f1f" }}>
                <td style={td()}>
                  <div style={{ fontFamily: "monospace", fontSize: 12 }}>{r.window_end_at}</div>
                  <div style={{ fontSize: 11, opacity: 0.75 }}>created {r.created_at}</div>
                </td>
                <td style={td()}><StatusBadge status={r.status} /></td>
                <td style={td()}>
                  <Badge tone={r.anchor_integrity_ok ? "good" : "bad"}>
                    {r.anchor_integrity_ok ? "IMMUTABILITY OK" : "IMMUTABILITY FAIL"}
                  </Badge>
                </td>
                <td style={td()}>
                  {r.onchain_verified_ok == null ? (
                    <Badge tone="neutral">NOT VERIFIED</Badge>
                  ) : r.onchain_verified_ok ? (
                    <Badge tone="good">ON-CHAIN MATCH</Badge>
                  ) : (
                    <Badge tone="bad">ON-CHAIN FAIL</Badge>
                  )}
                </td>
                <td style={td()}>
                  <div style={{ fontFamily: "monospace", fontSize: 12 }}>seq {r.head_seq}</div>
                  <div style={{ fontFamily: "monospace", fontSize: 12, opacity: 0.9 }} title={r.head_event_hash}>
                    {r.head_event_hash.slice(0, 10)}…{r.head_event_hash.slice(-8)}
                  </div>
                </td>
                <td style={td()}>
                  {r.tx_hash ? (
                    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                      <span style={{ fontFamily: "monospace", fontSize: 12 }} title={r.tx_hash}>
                        {r.tx_hash.slice(0, 10)}…{r.tx_hash.slice(-6)}
                      </span>
                      <CopyButton text={r.tx_hash} />
                    </div>
                  ) : <span style={{ fontSize: 12, opacity: 0.7 }}>—</span>}
                </td>
                <td style={td()}>
                  <Link href={`/efos/ops/ledger/anchors/${encodeURIComponent(r.batch_id)}`} style={linkBtn()}>
                    Open ↗
                  </Link>
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 ? (
              <tr><td colSpan={7} style={{ padding: 12, opacity: 0.8 }}>No ops ledger anchor batches found.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {/* Dry-run preview modal */}
      {modalOpen ? (
        <Modal title="Dry-run preview: Ops Ledger Anchor Batch" onClose={closeModal}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
            <Badge tone="neutral">{chain_id}/{network}</Badge>
            <Badge tone="neutral">{cadence}</Badge>
            <div style={{ fontFamily: "monospace", fontSize: 12, opacity: 0.85 }}>
              window_end_at {windowEndAt || defaultWindowEndAt}
            </div>
          </div>

          {preview?.batch_preview ? (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <Field k="head_seq" v={String(preview.batch_preview.head_seq ?? "—")} mono />
                <Field k="head_event_hash" v={String(preview.batch_preview.head_event_hash ?? "—")} mono />
                <Field k="leaf_hash" v={String(preview.batch_preview.leaf_hash ?? "—")} mono />
                <Field k="merkle_root" v={String(preview.batch_preview.merkle_root ?? "—")} mono />
                <Field k="payload_sha256" v={String(preview.batch_preview.payload_sha256 ?? "—")} mono />
                <Field k="anchor_config_hash" v={String(preview.batch_preview.anchor_config_hash ?? "—")} mono />
              </div>
              <div style={{ marginTop: 12 }}>
                <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 6 }}>Batch preview JSON</div>
                <pre style={pre()}>{JSON.stringify(preview.batch_preview, null, 2)}</pre>
              </div>
            </>
          ) : (
            <div style={{ opacity: 0.8 }}>No preview loaded.</div>
          )}

          <div style={{ marginTop: 14, display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <button onClick={closeModal} style={btn()} disabled={createBusy}>Cancel</button>
            <button onClick={doCreateBatch} style={btnPrimary()} disabled={createBusy}>
              {createBusy ? "Creating…" : "Create batch"}
            </button>
          </div>
          <div style={{ marginTop: 10, fontSize: 12, opacity: 0.75 }}>
            This creates the batch in EFOS only. Submission/signing is a separate step (tx_hash).
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

// ── Shell with Suspense (required for useSearchParams in Next.js 15) ──

export default function OpsLedgerAnchorsListPage() {
  return (
    <Suspense fallback={<div style={{ padding: 24, opacity: 0.7 }}>Loading…</div>}>
      <OpsLedgerAnchorsInner />
    </Suspense>
  );
}

// ── Sub-components ───────────────────────────────────────────────

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div style={overlay()} onMouseDown={onClose}>
      <div style={modal()} onMouseDown={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <div style={{ fontWeight: 900 }}>{title}</div>
          <button onClick={onClose} style={btnSmall()}>✕</button>
        </div>
        <div style={{ marginTop: 12 }}>{children}</div>
      </div>
    </div>
  );
}

function Field({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div style={{ border: "1px solid #1f1f1f", borderRadius: 12, padding: 10, background: "#0b0b0b" }}>
      <div style={{ fontSize: 12, opacity: 0.75 }}>{k}</div>
      <div style={{ marginTop: 4, fontSize: 12, fontFamily: mono ? "monospace" : "inherit" }}>{v}</div>
    </div>
  );
}

function Badge({ tone, children }: { tone: "good" | "bad" | "neutral"; children: React.ReactNode }) {
  const bg = tone === "good" ? "#0f1a0f" : tone === "bad" ? "#2a0f0f" : "#111";
  return (
    <span style={{ padding: "2px 10px", borderRadius: 999, border: "1px solid #333", background: bg, fontSize: 12, fontWeight: 800 }}>
      {children}
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  const tone = status === "confirmed" ? "good" : status === "failed" ? "bad" : "neutral";
  return <Badge tone={tone}>{status}</Badge>;
}

function Select({ label, value, onChange, options }: {
  label: string; value: string; onChange: (v: string) => void; options: string[];
}) {
  return (
    <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, opacity: 0.9 }}>
      <span style={{ opacity: 0.75 }}>{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ padding: "6px 10px", borderRadius: 10, border: "1px solid #333", background: "#111", color: "#fff" }}
      >
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = React.useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 900); } catch { /* ignore */ }
  }
  return <button onClick={copy} style={btnSmall()}>{copied ? "Copied" : "Copy"}</button>;
}

// ── Style helpers ────────────────────────────────────────────────

function btn() {
  return { padding: "8px 12px", borderRadius: 10, border: "1px solid #333", background: "#111", color: "#fff", cursor: "pointer" } as const;
}
function btnPrimary() {
  return { padding: "8px 12px", borderRadius: 10, border: "1px solid #333", background: "#1a1a1a", color: "#fff", cursor: "pointer", fontWeight: 900 } as const;
}
function btnSmall() {
  return { padding: "6px 10px", borderRadius: 10, border: "1px solid #333", background: "#111", color: "#fff", cursor: "pointer", fontSize: 12 } as const;
}
function linkBtn() {
  return { display: "inline-block", padding: "6px 10px", borderRadius: 10, border: "1px solid #333", background: "#111", color: "#fff", textDecoration: "none", fontSize: 12 } as const;
}
function th() { return { padding: 10, borderBottom: "1px solid #1f1f1f" } as const; }
function td() { return { padding: 10, verticalAlign: "top" } as const; }
function errBox() { return { marginTop: 14, padding: 12, borderRadius: 12, border: "1px solid #333", background: "#1a0f0f" } as const; }
function pre() {
  return { margin: 0, padding: 12, borderRadius: 12, border: "1px solid #1f1f1f", background: "#0b0b0b", color: "#fff", fontSize: 12, overflowX: "auto" as const };
}
function overlay() {
  return { position: "fixed" as const, inset: 0, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, zIndex: 50 };
}
function modal() {
  return { width: "min(980px, 100%)", maxHeight: "85vh", overflow: "auto" as const, borderRadius: 16, border: "1px solid #2a2a2a", background: "#0f0f0f", padding: 14 };
}
