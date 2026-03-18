"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { apiFetch } from "../../../lib/api";

type CR = {
  change_request_id: string;
  recommendation_id: string | null;
  kind: string;
  status: string;
  title: string;
  rationale?: string;
  proposed_change_hash: string;
  policy_snapshot_version: number | null;
  policy_snapshot_hash: string | null;
  proposed_by: string;
  approved_by: string | null;
  applied_by: string | null;
  proposed_at: string;
  approved_at: string | null;
  applied_at: string | null;
  rejected_at: string | null;
  reject_reason: string | null;
};

const STATUSES = ["proposed", "approved", "applied", "rejected", "cancelled"] as const;

// ── Inner component ───────────────────────────────────────────────────────────

function ChangeRequestsInner() {
  const sp = useSearchParams();
  const router = useRouter();

  const status = sp.get("status") ?? "proposed";

  const [rows, setRows] = useState<CR[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  function setParam(k: string, v: string) {
    const u = new URL(window.location.href);
    if (v) u.searchParams.set(k, v);
    else u.searchParams.delete(k);
    router.push(u.pathname + "?" + u.searchParams.toString());
  }

  async function load() {
    setLoading(true);
    setErr(null);
    try {
      const data = await apiFetch<{ rows: CR[] }>(`/v1/efos/change-requests?status=${status}&limit=50`);
      setRows(data.rows ?? []);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Network error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [status]);

  return (
    <div style={{ padding: 24 }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: 18 }}>Change Requests</div>
          <div style={{ fontSize: 12, opacity: 0.8 }}>
            Policy-gated changes. Only approved CRs can be applied. Every transition is logged to the Ops Ledger.
          </div>
        </div>
        <Link href="/efos/recommendations" style={linkBtn()}>Recommendations ↗</Link>
      </div>

      {/* Status tabs */}
      <div style={{ marginTop: 14, display: "flex", gap: 6, flexWrap: "wrap" }}>
        {STATUSES.map((s) => (
          <button
            key={s}
            onClick={() => setParam("status", s)}
            style={{
              ...btn(),
              ...(status === s ? { background: "#1a1a1a", border: "1px solid #555", fontWeight: 900 } : {}),
            }}
          >
            {s}
          </button>
        ))}
        <button onClick={load} style={{ ...btn(), marginLeft: 8 }}>Refresh</button>
      </div>

      {err && <div style={errBox()}>{err}</div>}
      {loading && <div style={{ marginTop: 14, opacity: 0.8 }}>Loading…</div>}

      {/* Table */}
      <div style={{ marginTop: 14, border: "1px solid #1f1f1f", borderRadius: 14, overflow: "hidden", background: "#0f0f0f" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ textAlign: "left", fontSize: 12, opacity: 0.85 }}>
              <th style={th()}>Proposed</th>
              <th style={th()}>Kind</th>
              <th style={th()}>Status</th>
              <th style={th()}>Title</th>
              <th style={th()}>Proposed by</th>
              <th style={th()}></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.change_request_id} style={{ borderTop: "1px solid #1f1f1f" }}>
                <td style={td()}>
                  <div style={{ fontFamily: "monospace", fontSize: 12 }}>
                    {r.proposed_at.slice(0, 16).replace("T", " ")}
                  </div>
                  {r.recommendation_id && (
                    <div style={{ fontSize: 11, opacity: 0.6, marginTop: 2 }}>
                      from rec
                    </div>
                  )}
                </td>
                <td style={td()}><Badge tone="neutral">{r.kind}</Badge></td>
                <td style={td()}>
                  <StatusBadge status={r.status} />
                </td>
                <td style={td()}>
                  <div style={{ fontWeight: 800 }}>{r.title}</div>
                  <div style={{ fontFamily: "monospace", fontSize: 11, opacity: 0.55, marginTop: 3 }}>
                    {r.change_request_id}
                  </div>
                </td>
                <td style={td()}>
                  <span style={{ fontSize: 12, fontFamily: "monospace" }}>{r.proposed_by}</span>
                </td>
                <td style={td()}>
                  <Link
                    href={`/efos/change-requests/${encodeURIComponent(r.change_request_id)}`}
                    style={linkBtn()}
                  >
                    Open ↗
                  </Link>
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={6} style={{ padding: 16, opacity: 0.6, fontSize: 13 }}>
                  No change requests with status="{status}".
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Suspense shell ────────────────────────────────────────────────────────────

export default function ChangeRequestsPage() {
  return (
    <Suspense fallback={<div style={{ padding: 24, opacity: 0.7 }}>Loading…</div>}>
      <ChangeRequestsInner />
    </Suspense>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const tone: "good" | "bad" | "warn" | "neutral" =
    status === "applied" ? "good" :
    status === "rejected" || status === "cancelled" ? "bad" :
    status === "approved" ? "warn" :
    "neutral";
  return <Badge tone={tone}>{status}</Badge>;
}

function Badge({ tone, children }: { tone: "good" | "bad" | "warn" | "neutral"; children: React.ReactNode }) {
  const bg = tone === "good" ? "#0f1a0f" : tone === "bad" ? "#2a0f0f" : tone === "warn" ? "#1a1500" : "#111";
  const border = tone === "good" ? "#2a4a2a" : tone === "bad" ? "#4a2a2a" : tone === "warn" ? "#3a3000" : "#333";
  return (
    <span style={{ padding: "2px 10px", borderRadius: 999, border: `1px solid ${border}`, background: bg, fontSize: 12, fontWeight: 800 }}>
      {children}
    </span>
  );
}

function btn() { return { padding: "8px 12px", borderRadius: 10, border: "1px solid #333", background: "#111", color: "#fff", cursor: "pointer", fontSize: 13 } as const; }
function linkBtn() { return { display: "inline-block", padding: "6px 12px", borderRadius: 10, border: "1px solid #333", background: "#111", color: "#fff", textDecoration: "none", fontSize: 12 } as const; }
function th() { return { padding: 10, borderBottom: "1px solid #1f1f1f" } as const; }
function td() { return { padding: 10, verticalAlign: "top" as const } as const; }
function errBox() { return { marginTop: 14, padding: 12, borderRadius: 12, border: "1px solid #4a2a2a", background: "#1a0f0f", fontSize: 13 } as const; }
